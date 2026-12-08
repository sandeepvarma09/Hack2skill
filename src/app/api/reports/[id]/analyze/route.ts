import { downloadItemImage, getItem } from "@/lib/db/items";
import { runReanalyze } from "@/lib/agents/orchestrator";
import { handleRouteError, jsonError, uuidSchema } from "@/lib/api";

// Calls Gemini; allow time on serverless hosts.
export const maxDuration = 60;

/** Runs (or re-runs) the Vision Agent on a saved report's photo and stores the result. */
export async function POST(_request: Request, ctx: RouteContext<"/api/reports/[id]/analyze">) {
  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) return jsonError(400, "Invalid report id");

  try {
    const item = await getItem(id);
    if (!item) return jsonError(404, "Report not found");
    const image = await downloadItemImage(item);
    if (!image) return jsonError(422, "This report has no stored photo");
    const analysis = await runReanalyze(item, image);
    if (!analysis) return jsonError(500, "Analysis could not be saved");
    return Response.json({ analysis }, { status: analysis.status === "completed" ? 200 : 502 });
  } catch (err) {
    return handleRouteError(err);
  }
}
