import { listRunsForItem } from "@/lib/db/agent-runs";
import { handleRouteError, jsonError, uuidSchema } from "@/lib/api";

/** Agent runs of the workflows started by this report. Summaries are sanitised server-side. */
export async function GET(_request: Request, ctx: RouteContext<"/api/reports/[id]/agent-activity">) {
  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) return jsonError(400, "Invalid report id");
  try {
    return Response.json({ runs: await listRunsForItem(id) });
  } catch (err) {
    return handleRouteError(err);
  }
}
