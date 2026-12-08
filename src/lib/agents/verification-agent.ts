import { z } from "zod";
import type { MatchView, Report } from "@/types";
import { getPrivateRecord } from "@/lib/db/items";
import {
  listPublicQuestions,
  listQuestionSecrets,
  recordAttempt,
  replaceQuestions,
  updateAttemptState,
  type GeneratedQuestion,
  type PublicQuestion,
} from "@/lib/db/workflow";
import {
  afterFailedAttempt,
  aggregate,
  checkAnswer,
  checkAttemptAllowed,
  leaksPublicInfo,
  normalizeAnswer,
  type VerificationOutcome,
} from "@/lib/verification/answers";
import { generateJson } from "./gemini-json";

/**
 * VERIFICATION AGENT
 * - Builds ownership questions ONLY from the lost-item owner's private details.
 * - Rejects any question whose answer is visible in public info (deterministic check).
 * - Stores expected answers in a server-only table; never returns them.
 * - Checks answers on the server with deterministic fuzzy matching and attempt limits.
 */

const questionSetSchema = z.object({
  questions: z
    .array(
      z.object({
        question: z.string().min(8).max(200),
        expected_answer: z.string().min(1).max(200),
        accepted_variants: z.array(z.string().min(1).max(200)).max(5),
        source_field: z.string().min(1).max(40),
      }),
    )
    .min(1)
    .max(5),
});

const SYSTEM = `You are the Verification Agent of a campus lost-and-found system.
Write 3 to 5 ownership verification questions for the person claiming a LOST item.
Rules:
- Each question must be answerable ONLY from the PRIVATE OWNER NOTES.
- Never ask about anything in the PUBLIC INFORMATION (name, colour, brand, category, place, visible features): finders can see it.
- Never include the answer, or a hint to it, in the question text.
- expected_answer: short (a few words), taken from the private notes, not invented.
- accepted_variants: other reasonable ways to say the same answer (may be empty).
- source_field: "ownerNotes".
- If the private notes contain fewer facts, write fewer questions. Do not invent facts.`;

function publicText(...reports: Report[]): string {
  return reports
    .map((r) => {
      const v = r.aiAnalysis?.status === "completed" ? r.aiAnalysis.result : null;
      return [
        r.itemName,
        r.description,
        r.colour,
        r.brand ?? "",
        r.category,
        r.location,
        v ? [v.object_type, v.brand, v.material, v.shape, ...v.color, ...v.distinguishing_features, ...v.additional_observations].join(" ") : "",
      ].join(" ");
    })
    .join(" ");
}

/** Removes leaking and duplicate questions. Exported for tests via pure inputs. */
export function filterQuestions(questions: GeneratedQuestion[], publicInfo: string): GeneratedQuestion[] {
  const seen = new Set<string>();
  return questions.filter((q) => {
    const key = normalizeAnswer(q.question);
    if (seen.has(key)) return false;
    seen.add(key);
    if (leaksPublicInfo(q.expected_answer, publicInfo)) return false;
    if (normalizeAnswer(q.question).includes(normalizeAnswer(q.expected_answer))) return false;
    return true;
  });
}

export type GenerateResult =
  | { ok: true; count: number; generatedBy: "ai" | "template" }
  | { ok: false; reason: string };

export async function generateQuestions(view: MatchView): Promise<GenerateResult> {
  const record = await getPrivateRecord(view.lost.id);
  const notes = record?.ownerNotes;
  if (!notes || notes.trim().length < 8) {
    return { ok: false, reason: "The owner gave no private details, so questions cannot be generated. Staff review needed." };
  }
  const publicInfo = publicText(view.lost, view.found);

  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await generateJson(
      questionSetSchema,
      SYSTEM,
      `PUBLIC INFORMATION (not secret, do not ask about it):\n${publicInfo}\n\nPRIVATE OWNER NOTES:\n${notes}`,
    );
    if (!result) break; // Gemini unavailable: use the template below
    const valid = filterQuestions(result.questions, publicInfo);
    if (valid.length >= 2 || (valid.length === 1 && attempt === 1)) {
      await replaceQuestions(view.match.id, valid, "ai");
      return { ok: true, count: valid.length, generatedBy: "ai" };
    }
  }

  // Deterministic fallback (no AI): one question over the whole private note.
  const template: GeneratedQuestion = {
    question:
      "Describe the private identifying details you gave when you reported this item (for example marks, stickers, contents or lock screen).",
    expected_answer: notes,
    accepted_variants: [],
    source_field: "ownerNotes",
  };
  if (leaksPublicInfo(notes, publicInfo)) {
    return { ok: false, reason: "The private details are already visible in public information. Staff review needed." };
  }
  await replaceQuestions(view.match.id, [template], "template");
  return { ok: true, count: 1, generatedBy: "template" };
}

export async function getQuestions(matchId: string): Promise<PublicQuestion[]> {
  return listPublicQuestions(matchId);
}

export const answersSchema = z
  .array(z.object({ questionId: z.uuid(), answer: z.string().max(300) }))
  .min(1)
  .max(5);

export type SubmitResult =
  | {
      ok: true;
      outcome: VerificationOutcome;
      attemptsRemaining: number;
      lockedUntil: string | null;
      exhausted: boolean;
    }
  | { ok: false; reason: "locked" | "exhausted" | "not_open" | "no_questions"; retryAt?: string };

export async function submitAnswers(
  view: MatchView,
  claimantRef: string,
  answers: z.infer<typeof answersSchema>,
  now = new Date(),
): Promise<SubmitResult> {
  const { match } = view;
  if (match.workflowStatus !== "verification_pending") return { ok: false, reason: "not_open" };

  const state = { attemptsUsed: match.attemptsUsed, maxAttempts: match.maxAttempts, lockedUntil: match.lockedUntil };
  const allowed = checkAttemptAllowed(state, now);
  if (!allowed.allowed) return { ok: false, reason: allowed.reason, retryAt: allowed.retryAt };

  const secrets = await listQuestionSecrets(match.id);
  if (secrets.length === 0) return { ok: false, reason: "no_questions" };

  const given = new Map(answers.map((a) => [a.questionId, a.answer]));
  const verdicts = secrets.map((s) => checkAnswer(given.get(s.questionId) ?? "", s.expectedAnswer, s.acceptedVariants));
  const { outcome, score } = aggregate(verdicts);

  // Summary stores counts only, never answers or expected values.
  await recordAttempt({
    match_id: match.id,
    claimant_ref: claimantRef,
    result: outcome,
    score,
    summary: {
      questions: verdicts.length,
      matched: verdicts.filter((v) => v === "match").length,
      unsure: verdicts.filter((v) => v === "unsure").length,
    },
  });

  let next = state;
  if (outcome === "failed") {
    next = afterFailedAttempt(state, now);
    await updateAttemptState(match.id, { attempts_used: next.attemptsUsed, locked_until: next.lockedUntil });
  }
  return {
    ok: true,
    outcome,
    attemptsRemaining: Math.max(0, next.maxAttempts - next.attemptsUsed),
    lockedUntil: outcome === "failed" ? next.lockedUntil : null,
    exhausted: next.attemptsUsed >= next.maxAttempts,
  };
}
