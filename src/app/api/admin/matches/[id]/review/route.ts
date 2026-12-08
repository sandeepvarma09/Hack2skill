import { z } from "zod";
import { runAdminDecision } from "@/lib/agents/orchestrator";
import { handleRouteError, jsonError, requireAdmin, uuidSchema } from "@/lib/api";

const bodySchema = z.object({ decision: z.enum(["approve", "reject"]), note: z.string().trim().max(500).default("") });

export async function POST(request: Request, ctx: RouteContext<"/api/admin/matches/[id]/review">) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) return jsonError(400, "Invalid match id");
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError(400, "decision must be approve or reject");
  try {
    const view = await runAdminDecision(id, body.data.decision, body.data.note || `Admin ${body.data.decision}d`);
    return view ? Response.json({ status: view.match.workflowStatus }) : jsonError(404, "Match not found");
  } catch (err) {
    return handleRouteError(err);
  }
}
