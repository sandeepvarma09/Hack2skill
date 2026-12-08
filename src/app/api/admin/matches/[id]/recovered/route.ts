import { z } from "zod";
import { runAdminRecovered } from "@/lib/agents/orchestrator";
import { handleRouteError, jsonError, requireAdmin, uuidSchema } from "@/lib/api";

const bodySchema = z.object({ note: z.string().trim().max(500).default("") });

export async function POST(request: Request, ctx: RouteContext<"/api/admin/matches/[id]/recovered">) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) return jsonError(400, "Invalid match id");
  const body = bodySchema.safeParse((await request.json().catch(() => ({}))) ?? {});
  if (!body.success) return jsonError(400, "Invalid note");
  try {
    const view = await runAdminRecovered(id, body.data.note || "Item handed over at the lost & found desk");
    return view ? Response.json({ status: view.match.workflowStatus }) : jsonError(404, "Match not found");
  } catch (err) {
    return handleRouteError(err);
  }
}
