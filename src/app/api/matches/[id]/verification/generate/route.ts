import { runStartVerification } from "@/lib/agents/orchestrator";
import { handleRouteError, jsonError, requireAdmin, uuidSchema } from "@/lib/api";

// Calls Gemini; allow time on serverless hosts.
export const maxDuration = 60;

/** Admin: (re)generate verification questions for a match. */
export async function POST(_request: Request, ctx: RouteContext<"/api/matches/[id]/verification/generate">) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) return jsonError(400, "Invalid match id");
  try {
    const view = await runStartVerification(id);
    return view ? Response.json({ status: view.match.workflowStatus }) : jsonError(404, "Match not found");
  } catch (err) {
    return handleRouteError(err);
  }
}
