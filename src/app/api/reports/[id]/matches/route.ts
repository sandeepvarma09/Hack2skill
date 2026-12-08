import { listMatchViewsForItem } from "@/lib/db/matches";
import { handleRouteError, jsonError, uuidSchema } from "@/lib/api";

/** Ranked matches for one report. Public item fields only. */
export async function GET(_request: Request, ctx: RouteContext<"/api/reports/[id]/matches">) {
  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) return jsonError(400, "Invalid report id");
  try {
    return Response.json({ matches: await listMatchViewsForItem(id) });
  } catch (err) {
    return handleRouteError(err);
  }
}
