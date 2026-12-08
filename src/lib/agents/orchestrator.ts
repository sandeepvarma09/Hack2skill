import { randomUUID } from "node:crypto";
import type { z } from "zod";
import type { AgentRunAgent, MatchView, Report } from "@/types";
import type { ReportInput } from "@/lib/report-schema";
import { getGeminiEnv } from "@/lib/env";
import { createItem, type UploadedImage } from "@/lib/db/items";
import { getMatchView, listMatchViewsForItem } from "@/lib/db/matches";
import { recordEvent } from "@/lib/db/workflow";
import { logAgentRun } from "@/lib/db/agent-runs";
import type { StoredAnalysis } from "./schemas";
import { runVisionForItem } from "./run-vision";
import { findMatchesForItem } from "./detective-agent";
import { generateQuestions, submitAnswers, type answersSchema } from "./verification-agent";
import { adminDecision, handleVerificationResult, markRecovered, transition } from "./recovery-agent";

/**
 * ORCHESTRATOR
 * The only place that sequences the agents. Each step is isolated: a failing
 * agent is recorded and never loses data saved by earlier steps. Every agent
 * invocation writes a sanitised row to agent_runs (real inputs/outputs only).
 * Callers (route handlers) are responsible for authorization BEFORE calling in.
 */

/** Matches at or above this score get verification questions automatically. */
export const VERIFICATION_TRIGGER_SCORE = 50;

export type AgentName = Exclude<AgentRunAgent, "orchestrator">;

export interface StepReport {
  agent: AgentName;
  status: "ok" | "failed" | "skipped";
  durationMs: number;
  detail?: string;
  error?: string;
}

interface StepContext<T> {
  workflowId: string;
  agent: AgentName;
  operation: string;
  itemId?: string | null;
  matchId?: string | null;
  input: Record<string, unknown>;
  /** Builds the logged output summary from the result. */
  output: (value: T) => Record<string, unknown>;
  /** Marks a resolved value as a failure (e.g. Vision returned an error result). */
  failedIf?: (value: T) => string | null;
  model?: string | null;
}

async function step<T>(steps: StepReport[], ctx: StepContext<T>, fn: () => Promise<T>): Promise<T | null> {
  const started = Date.now();
  try {
    const value = await fn();
    const durationMs = Date.now() - started;
    const failure = ctx.failedIf?.(value) ?? null;
    steps.push({ agent: ctx.agent, status: failure ? "failed" : "ok", durationMs, ...(failure ? { error: failure } : {}) });
    await logAgentRun({
      workflowId: ctx.workflowId,
      agent: ctx.agent,
      operation: ctx.operation,
      itemId: ctx.itemId,
      matchId: ctx.matchId,
      status: failure ? "failed" : "ok",
      input: ctx.input,
      output: ctx.output(value),
      error: failure,
      model: ctx.model,
      durationMs,
    });
    return value;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    const durationMs = Date.now() - started;
    console.error(`[orchestrator] ${ctx.agent}.${ctx.operation} failed`, message);
    steps.push({ agent: ctx.agent, status: "failed", durationMs, error: message });
    await logAgentRun({
      workflowId: ctx.workflowId,
      agent: ctx.agent,
      operation: ctx.operation,
      itemId: ctx.itemId,
      matchId: ctx.matchId,
      status: "failed",
      input: ctx.input,
      error: message,
      model: ctx.model,
      durationMs,
    });
    return null;
  }
}

const geminiModel = () => getGeminiEnv()?.model ?? null;

function imageSummary(image: UploadedImage): string {
  return `present, ${Math.round(image.bytes.length / 1024)} KB ${image.mime.replace("image/", "")}`;
}

export interface IntakeReport {
  workflowId: string;
  itemId: string;
  claimCode: string | null;
  analysis: StoredAnalysis | null;
  matchesFound: number;
  verificationStarted: number;
  steps: StepReport[];
}

/** New report: save -> Vision -> Detective -> Verification (strong matches). */
export async function runIntake(
  input: ReportInput,
  image: UploadedImage,
  options: { demoKey?: string; userId?: string | null } = {},
): Promise<IntakeReport & { report: Report }> {
  const workflowId = randomUUID();
  const started = Date.now();
  const steps: StepReport[] = [];
  // Saving is not an agent step: if it fails the whole request fails.
  const { report, claimCode } = await createItem(input, image, options);

  const analysis = await step(
    steps,
    {
      workflowId,
      agent: "vision",
      operation: "analyze_image",
      itemId: report.id,
      input: { item_id: report.id, item_type: report.type, image: imageSummary(image) },
      output: (a) =>
        a.status === "completed"
          ? {
              category: a.result.category,
              object_type: a.result.object_type,
              color: a.result.color,
              brand: a.result.brand,
              features: a.result.distinguishing_features.length,
              confidence: a.result.confidence,
            }
          : { status: "failed", code: a.error.code },
      failedIf: (a) => (a.status === "failed" ? a.error.message : null),
      model: geminiModel(),
    },
    () => runVisionForItem(report.id, image),
  );

  const run = await step(
    steps,
    {
      workflowId,
      agent: "detective",
      operation: "find_matches",
      itemId: report.id,
      input: { item_id: report.id, item_type: report.type, vision_available: analysis?.status === "completed" },
      output: (r) => ({
        candidates_checked: r.candidatesScored,
        matches_saved: r.matches.length,
        top_score: r.matches[0]?.matching_score ?? null,
        top_signals_used: r.matches[0]?.signals_used ?? [],
        scoring: "deterministic v1 (explanations may use Gemini)",
      }),
    },
    () => findMatchesForItem(report.id),
  );

  let verificationStarted = 0;
  const strong = (run?.matches ?? []).filter((m) => m.matching_score >= VERIFICATION_TRIGGER_SCORE);
  if (run && strong.length === 0) {
    steps.push({ agent: "verification", status: "skipped", durationMs: 0, detail: "no match scored 50 or more" });
    await logAgentRun({
      workflowId,
      agent: "verification",
      operation: "generate_questions",
      itemId: report.id,
      status: "skipped",
      input: { item_id: report.id, threshold: VERIFICATION_TRIGGER_SCORE },
      output: { reason: "no match scored 50 or more" },
    });
  }
  if (strong.length > 0) {
    // One query for all match rows of this report, then verify strong matches in parallel.
    const views = await listMatchViewsForItem(report.id);
    const started = await Promise.all(
      strong.map((m) => {
        const view = views.find((v) => v.match.lostReportId === m.lost_item_id && v.match.foundReportId === m.found_item_id);
        return view && view.match.workflowStatus === "potential_match" ? startVerification(view, workflowId, steps) : null;
      }),
    );
    verificationStarted = started.filter(Boolean).length;
  }

  await logAgentRun({
    workflowId,
    agent: "orchestrator",
    operation: "intake",
    itemId: report.id,
    status: steps.some((s) => s.status === "failed") ? "failed" : "ok",
    input: { item_id: report.id, item_type: report.type, demo: Boolean(options.demoKey) },
    output: {
      steps: steps.map((s) => `${s.agent}:${s.status}`),
      matches_found: run?.matches.length ?? 0,
      verification_started: verificationStarted,
    },
    durationMs: Date.now() - started,
  });

  return {
    report: { ...report, aiAnalysis: analysis, isDemo: Boolean(options.demoKey) },
    workflowId,
    itemId: report.id,
    claimCode,
    analysis,
    matchesFound: run?.matches.length ?? 0,
    verificationStarted,
    steps,
  };
}

/** Verification Agent generates questions; Recovery Agent moves the workflow. */
async function startVerification(view: MatchView, workflowId: string, steps: StepReport[]): Promise<MatchView | null> {
  const generated = await step(
    steps,
    {
      workflowId,
      agent: "verification",
      operation: "generate_questions",
      itemId: view.lost.id,
      matchId: view.match.id,
      input: { match_id: view.match.id, score: view.match.score, private_details: "server-side only (not logged)" },
      output: (g) => (g.ok ? { questions_generated: g.count, generated_by: g.generatedBy } : { questions_generated: 0, reason: g.reason }),
      model: geminiModel(),
    },
    () => generateQuestions(view),
  );
  if (!generated) return null;

  const to = generated.ok ? "verification_pending" : "manual_review";
  return step(
    steps,
    {
      workflowId,
      agent: "recovery",
      operation: "transition",
      matchId: view.match.id,
      input: { from: view.match.workflowStatus, to },
      output: (v) => ({ workflow_status: v.match.workflowStatus, notifications: "in_app (lost owner + finder)" }),
    },
    async () => {
      if (!generated.ok) return transition(view, "manual_review", "system", { note: generated.reason });
      await recordEvent(view.match.id, "questions_generated", "system", { count: generated.count, generatedBy: generated.generatedBy });
      return transition(view, "verification_pending", "system", {
        detail: { questions: generated.count, generatedBy: generated.generatedBy },
      });
    },
  );
}

export type VerificationRun =
  | { ok: true; outcome: "passed" | "failed" | "uncertain"; attemptsRemaining: number; lockedUntil: string | null; status: string }
  | { ok: false; reason: "not_found" | "locked" | "exhausted" | "not_open" | "no_questions" | "error"; retryAt?: string };

/** Claimant submits answers (claim code already checked by the route). */
export async function runVerification(
  matchId: string,
  claimantRef: string,
  answers: z.infer<typeof answersSchema>,
): Promise<VerificationRun> {
  const view = await getMatchView(matchId);
  if (!view) return { ok: false, reason: "not_found" };
  const workflowId = randomUUID();
  const steps: StepReport[] = [];

  const result = await step(
    steps,
    {
      workflowId,
      agent: "verification",
      operation: "check_answers",
      matchId,
      input: { match_id: matchId, answers_submitted: answers.length, attempts_used: view.match.attemptsUsed },
      output: (r) =>
        r.ok
          ? { result: r.outcome, attempts_remaining: r.attemptsRemaining, locked: Boolean(r.lockedUntil), method: "deterministic fuzzy match" }
          : { refused: r.reason },
    },
    () => submitAnswers(view, claimantRef, answers),
  );
  if (!result) return { ok: false, reason: "error" };
  if (!result.ok) return result;

  const updated = await step(
    steps,
    {
      workflowId,
      agent: "recovery",
      operation: "handle_verification_result",
      matchId,
      input: { from: view.match.workflowStatus, result: result.outcome, exhausted: result.exhausted },
      output: (v) => ({ workflow_status: v.match.workflowStatus }),
    },
    () => handleVerificationResult(view, result),
  );
  return {
    ok: true,
    outcome: result.outcome,
    attemptsRemaining: result.attemptsRemaining,
    lockedUntil: result.lockedUntil,
    status: updated?.match.workflowStatus ?? view.match.workflowStatus,
  };
}

/** Runs one admin-triggered Recovery Agent operation and logs it. Throws on failure so routes can report it. */
async function adminStep(
  matchId: string,
  operation: string,
  input: Record<string, unknown>,
  fn: (view: MatchView) => Promise<MatchView>,
): Promise<MatchView | null> {
  const view = await getMatchView(matchId);
  if (!view) return null;
  const started = Date.now();
  const workflowId = randomUUID();
  try {
    const updated = await fn(view);
    await logAgentRun({
      workflowId,
      agent: "recovery",
      operation,
      matchId,
      status: "ok",
      input: { from: view.match.workflowStatus, actor: "admin", ...input },
      output: { workflow_status: updated.match.workflowStatus },
      durationMs: Date.now() - started,
    });
    return updated;
  } catch (err) {
    await logAgentRun({
      workflowId,
      agent: "recovery",
      operation,
      matchId,
      status: "failed",
      input: { from: view.match.workflowStatus, actor: "admin", ...input },
      error: err instanceof Error ? err.message : "Unknown error",
      durationMs: Date.now() - started,
    });
    throw err;
  }
}

/** Admin-only (checked by the route). */
export function runAdminDecision(matchId: string, decision: "approve" | "reject", note: string): Promise<MatchView | null> {
  return adminStep(matchId, `admin_${decision}`, { decision }, (view) => adminDecision(view, decision, note));
}

/** Admin-only (checked by the route). */
export function runAdminRecovered(matchId: string, note: string): Promise<MatchView | null> {
  return adminStep(matchId, "mark_recovered", {}, (view) => markRecovered(view, note));
}

/** Admin-only: (re)generate questions for a match in potential_match or manual_review. */
export async function runStartVerification(matchId: string): Promise<MatchView | null> {
  const view = await getMatchView(matchId);
  if (!view) return null;
  const steps: StepReport[] = [];
  const updated = await startVerification(view, randomUUID(), steps);
  const failed = steps.find((s) => s.status === "failed");
  if (failed) throw new Error(failed.error ?? "Verification could not start");
  return updated;
}

/** Re-runs the Vision Agent on a stored photo (retry button). */
export async function runReanalyze(item: Report, image: UploadedImage): Promise<StoredAnalysis | null> {
  const steps: StepReport[] = [];
  return step(
    steps,
    {
      workflowId: randomUUID(),
      agent: "vision",
      operation: "reanalyze_image",
      itemId: item.id,
      input: { item_id: item.id, item_type: item.type, image: imageSummary(image) },
      output: (a) =>
        a.status === "completed"
          ? { category: a.result.category, object_type: a.result.object_type, color: a.result.color, confidence: a.result.confidence }
          : { status: "failed", code: a.error.code },
      failedIf: (a) => (a.status === "failed" ? a.error.message : null),
      model: geminiModel(),
    },
    () => runVisionForItem(item.id, image),
  );
}

/** Admin: re-runs the Detective Agent for one report. Throws on failure. */
export async function runRematch(itemId: string) {
  const steps: StepReport[] = [];
  const run = await step(
    steps,
    {
      workflowId: randomUUID(),
      agent: "detective",
      operation: "find_matches",
      itemId,
      input: { item_id: itemId, trigger: "admin re-run" },
      output: (r) => ({ candidates_checked: r.candidatesScored, matches_saved: r.matches.length, top_score: r.matches[0]?.matching_score ?? null }),
    },
    () => findMatchesForItem(itemId),
  );
  if (!run) throw new Error(steps[0]?.error ?? "Matching failed");
  return run;
}
