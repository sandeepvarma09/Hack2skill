import { getItem } from "@/lib/db/items";
import { handleRouteError, jsonError, uuidSchema } from "@/lib/api";

export async function GET(_request: Request, ctx: RouteContext<"/api/reports/[id]">) {
  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) return jsonError(400, "Invalid report id");

  try {
    const item = await getItem(id);
    return item ? Response.json({ item }) : jsonError(404, "Report not found");
  } catch (err) {
    return handleRouteError(err);
  }
}
