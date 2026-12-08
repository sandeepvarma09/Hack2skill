import { z } from "zod";
import { REPORT_STATUSES } from "@/types";
import { updateItemStatus } from "@/lib/db/items";
import { handleRouteError, jsonError, requireAdmin, uuidSchema } from "@/lib/api";

const bodySchema = z.object({ status: z.enum(REPORT_STATUSES) });

/** Admin only. */
export async function PATCH(request: Request, ctx: RouteContext<"/api/reports/[id]/status">) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) return jsonError(400, "Invalid report id");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "Expected a JSON body");
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return jsonError(400, "Invalid status", z.flattenError(parsed.error).fieldErrors);

  try {
    const item = await updateItemStatus(id, parsed.data.status);
    return item ? Response.json({ item }) : jsonError(404, "Report not found");
  } catch (err) {
    return handleRouteError(err);
  }
}
