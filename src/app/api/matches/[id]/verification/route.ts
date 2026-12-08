import { getMatchView } from "@/lib/db/matches";
import { getQuestions } from "@/lib/agents/verification-agent";
import { claimCodeValidForMatch } from "@/lib/auth/claim";
import { rateLimit } from "@/lib/auth/admin";
import { clientKey, handleRouteError, jsonError, uuidSchema } from "@/lib/api";

/** Claimant view: question TEXT only, plus attempt state. Requires the claim code (x-claim-code header). */
export async function GET(request: Request, ctx: RouteContext<"/api/matches/[id]/verification">) {
  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) return jsonError(400, "Invalid match id");
  if (!(await rateLimit(`claim:${clientKey(request)}`))) return jsonError(429, "Too many attempts. Wait a minute.");
  try {
    const view = await getMatchView(id);
    if (!view) return jsonError(404, "Match not found");
    if (!(await claimCodeValidForMatch(view.lost.id, request.headers.get("x-claim-code")))) {
      return jsonError(403, "Claim code is not valid for this match");
    }
    const { match } = view;
    return Response.json({
      status: match.workflowStatus,
      questions: match.workflowStatus === "verification_pending" ? await getQuestions(id) : [],
      attemptsRemaining: Math.max(0, match.maxAttempts - match.attemptsUsed),
      lockedUntil: match.lockedUntil,
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
