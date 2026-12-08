import { getServiceClient } from "@/lib/supabase/server";
import type { WorkflowStatus } from "@/lib/agents/workflow";
import { DbError } from "./items";
import { PUBLIC_QUESTION_COLUMNS } from "./columns";

/** SERVER ONLY data access for verification + recovery tables (all RLS deny-all). */

function fail(action: string, error: { message: string; code?: string }): DbError {
  if (error.code === "42P01" || error.code === "42703" || error.code === "PGRST204" || error.code === "PGRST205") {
    return new DbError(`${action}: run supabase/migrations/003_verification_recovery.sql in the Supabase SQL Editor first`, 503);
  }
  return new DbError(`${action}: ${error.message}`);
}

export interface WorkflowPatch {
  workflow_status: WorkflowStatus;
  verification_status: string;
  recovery_status: string;
  attempts_used?: number;
  locked_until?: string | null;
  workflow_note?: string | null;
}

/**
 * Compare-and-set update: only applies if the match is still in `from`,
 * so two concurrent requests cannot both move the same match.
 */
export async function updateMatchWorkflow(matchId: string, from: WorkflowStatus, patch: WorkflowPatch): Promise<boolean> {
  const { data, error } = await getServiceClient()
    .from("matches")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", matchId)
    .eq("workflow_status", from)
    .select("id");
  if (error) throw fail("Could not update match", error);
  return (data ?? []).length === 1;
}

export async function updateAttemptState(
  matchId: string,
  state: { attempts_used: number; locked_until: string | null },
): Promise<void> {
  const { error } = await getServiceClient()
    .from("matches")
    .update({ ...state, updated_at: new Date().toISOString() })
    .eq("id", matchId);
  if (error) throw fail("Could not update attempts", error);
}

export interface GeneratedQuestion {
  question: string;
  expected_answer: string;
  accepted_variants: string[];
  source_field: string;
}

export async function replaceQuestions(
  matchId: string,
  questions: GeneratedQuestion[],
  generatedBy: "ai" | "template",
): Promise<void> {
  const db = getServiceClient();
  const del = await db.from("verification_questions").delete().eq("match_id", matchId);
  if (del.error) throw fail("Could not reset questions", del.error);

  const { data, error } = await db
    .from("verification_questions")
    .insert(questions.map((q, i) => ({ match_id: matchId, question: q.question, position: i, generated_by: generatedBy })))
    .select("id, position");
  if (error || !data) throw fail("Could not save questions", error ?? { message: "no rows" });

  const byPosition = new Map(data.map((r) => [r.position as number, r.id as string]));
  const secrets = await db.from("verification_secrets").insert(
    questions.map((q, i) => ({
      question_id: byPosition.get(i),
      expected_answer: q.expected_answer,
      accepted_variants: q.accepted_variants,
      source_field: q.source_field,
    })),
  );
  if (secrets.error) {
    await db.from("verification_questions").delete().eq("match_id", matchId);
    throw fail("Could not save expected answers", secrets.error);
  }
}

export interface PublicQuestion {
  id: string;
  question: string;
  /** "ai" = written by Google Gemini, "template" = deterministic fallback. Not secret. */
  generatedBy: "ai" | "template";
}

/** Question text only. Never includes expected answers. */
export async function listPublicQuestions(matchId: string): Promise<PublicQuestion[]> {
  const { data, error } = await getServiceClient()
    .from("verification_questions")
    .select(PUBLIC_QUESTION_COLUMNS)
    .eq("match_id", matchId)
    .order("position");
  if (error) throw fail("Could not load questions", error);
  return (data as { id: string; question: string; generated_by: "ai" | "template" }[]).map(({ id, question, generated_by }) => ({
    id,
    question,
    generatedBy: generated_by,
  }));
}

export interface QuestionSecret {
  questionId: string;
  expectedAnswer: string;
  acceptedVariants: string[];
}

/** SERVER ONLY: expected answers for checking a submission. */
export async function listQuestionSecrets(matchId: string): Promise<QuestionSecret[]> {
  const { data, error } = await getServiceClient()
    .from("verification_questions")
    .select("id, verification_secrets(expected_answer, accepted_variants)")
    .eq("match_id", matchId)
    .order("position");
  if (error) throw fail("Could not load expected answers", error);
  return (data ?? []).flatMap((row) => {
    const raw = row.verification_secrets as unknown;
    const secret = (Array.isArray(raw) ? raw[0] : raw) as { expected_answer: string; accepted_variants: string[] } | null;
    return secret
      ? [{ questionId: row.id as string, expectedAnswer: secret.expected_answer, acceptedVariants: secret.accepted_variants ?? [] }]
      : [];
  });
}

export async function recordAttempt(row: {
  match_id: string;
  claimant_ref: string;
  result: "passed" | "failed" | "uncertain";
  score: number;
  summary: Record<string, unknown>;
}): Promise<void> {
  const { error } = await getServiceClient().from("verification_attempts").insert(row);
  if (error) throw fail("Could not record attempt", error);
}

export type Actor = "system" | "claimant" | "admin";

export interface RecoveryEvent {
  id: string;
  matchId: string;
  itemId: string | null;
  eventType: string;
  actor: Actor;
  detail: Record<string, unknown>;
  createdAt: string;
}

export async function recordEvent(
  matchId: string,
  eventType: string,
  actor: Actor,
  detail: Record<string, unknown> = {},
  itemId: string | null = null,
): Promise<void> {
  const { error } = await getServiceClient()
    .from("recovery_events")
    .insert({ match_id: matchId, item_id: itemId, event_type: eventType, actor, detail });
  if (error) throw fail("Could not record activity", error);
}

function toEvent(r: Record<string, unknown>): RecoveryEvent {
  return {
    id: r.id as string,
    matchId: r.match_id as string,
    itemId: (r.item_id as string | null) ?? null,
    eventType: r.event_type as string,
    actor: r.actor as Actor,
    detail: (r.detail as Record<string, unknown>) ?? {},
    createdAt: r.created_at as string,
  };
}

export async function listEvents(matchId: string): Promise<RecoveryEvent[]> {
  const { data, error } = await getServiceClient()
    .from("recovery_events")
    .select("id, match_id, item_id, event_type, actor, detail, created_at")
    .eq("match_id", matchId)
    .order("created_at");
  if (error) throw fail("Could not load activity", error);
  return (data ?? []).map(toEvent);
}

export async function listRecentEvents(limit = 15): Promise<RecoveryEvent[]> {
  const { data, error } = await getServiceClient()
    .from("recovery_events")
    .select("id, match_id, item_id, event_type, actor, detail, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw fail("Could not load activity", error);
  return (data ?? []).map(toEvent);
}

export async function notify(
  rows: { match_id: string; recipient_ref: string; title: string; body: string }[],
): Promise<void> {
  if (rows.length === 0) return;
  const { error } = await getServiceClient()
    .from("notifications")
    .insert(rows.map((r) => ({ ...r, channel: "in_app" })));
  if (error) throw fail("Could not record notification", error);
}
