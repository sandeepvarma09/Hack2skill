import { runRematch } from "@/lib/agents/orchestrator";
import { handleRouteError, jsonError, requireAdmin, uuidSchema } from "@/lib/api";

// Calls Gemini; allow time on serverless hosts.
export const maxDuration = 60;

/** Admin only. Re-runs the Detective Agent for one report. Idempotent: matches are upserted, never duplicated. */
export async function POST(_request: Request, ctx: RouteContext<"/api/reports/[id]/match">) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) return jsonError(400, "Invalid report id");
  try {
    return Response.json(await runRematch(id));
  } catch (err) {
    return handleRouteError(err);
  }
}
