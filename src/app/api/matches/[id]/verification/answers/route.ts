import { z } from "zod";
import { getMatchView } from "@/lib/db/matches";
import { answersSchema } from "@/lib/agents/verification-agent";
import { runVerification } from "@/lib/agents/orchestrator";
import { claimCodeValidForMatch, hashClaimCode } from "@/lib/auth/claim";
import { rateLimit } from "@/lib/auth/admin";
import { clientKey, handleRouteError, jsonError, uuidSchema } from "@/lib/api";

const bodySchema = z.object({ claimCode: z.string().min(4).max(40), answers: answersSchema });

const MESSAGES = {
  passed: "Verification passed. Staff will contact you to arrange the handover; bring your ID.",
  uncertain: "Some answers could not be confirmed automatically. Your claim was sent to staff for manual review.",
  failed: "The answers did not match the owner's details.",
} as const;

/**
 * Claimant submits answers. The response reveals only the overall result,
 * never which answer was wrong and never any expected answer.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/matches/[id]/verification/answers">) {
  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) return jsonError(400, "Invalid match id");
  if (!(await rateLimit(`claim:${clientKey(request)}`))) return jsonError(429, "Too many attempts. Wait a minute.");
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError(400, "Answer every question (max 300 characters each)");

  try {
    const view = await getMatchView(id);
    if (!view) return jsonError(404, "Match not found");
    if (!(await claimCodeValidForMatch(view.lost.id, body.data.claimCode))) {
      return jsonError(403, "Claim code is not valid for this match");
    }
    const claimantRef = `claim:${hashClaimCode(body.data.claimCode).slice(0, 12)}`;
    const run = await runVerification(id, claimantRef, body.data.answers);
    if (!run.ok) {
      const text = {
        not_found: "Match not found",
        locked: "Too many wrong answers. Try again later.",
        exhausted: "No attempts left. Staff will review this claim.",
        not_open: "This match is not waiting for answers.",
        no_questions: "No questions are available yet.",
        error: "Verification failed unexpectedly. Try again.",
      }[run.reason];
      return Response.json({ error: text, reason: run.reason, retryAt: run.retryAt ?? null }, { status: run.reason === "not_found" ? 404 : run.reason === "error" ? 500 : 409 });
    }
    let message: string = MESSAGES[run.outcome];
    if (run.outcome === "failed") {
      message += run.status === "manual_review"
        ? " No attempts left; staff will review this claim."
        : ` ${run.attemptsRemaining} attempt(s) left.`;
    }
    return Response.json({
      result: run.outcome,
      status: run.status,
      attemptsRemaining: run.attemptsRemaining,
      lockedUntil: run.lockedUntil,
      message,
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
