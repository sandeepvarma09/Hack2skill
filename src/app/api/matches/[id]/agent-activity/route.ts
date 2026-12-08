import { getMatchView } from "@/lib/db/matches";
import { listRunsForMatch } from "@/lib/db/agent-runs";
import { isAdmin } from "@/lib/auth/admin";
import { claimCodeValidForMatch } from "@/lib/auth/claim";
import { handleRouteError, jsonError, uuidSchema } from "@/lib/api";

/** Agent runs for a match. Admin session or the owner's claim code (x-claim-code). */
export async function GET(request: Request, ctx: RouteContext<"/api/matches/[id]/agent-activity">) {
  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) return jsonError(400, "Invalid match id");
  try {
    const view = await getMatchView(id);
    if (!view) return jsonError(404, "Match not found");
    const allowed = (await isAdmin()) || (await claimCodeValidForMatch(view.lost.id, request.headers.get("x-claim-code")));
    if (!allowed) return jsonError(403, "Not allowed");
    return Response.json({ runs: await listRunsForMatch(id) });
  } catch (err) {
    return handleRouteError(err);
  }
}
