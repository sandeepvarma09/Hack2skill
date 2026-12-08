import { listMatchViews } from "@/lib/db/matches";
import { handleRouteError, requireAdmin } from "@/lib/api";

const QUEUE = new Set(["manual_review", "verification_pending", "verification_passed", "recovery_in_progress"]);

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  try {
    const matches = (await listMatchViews(100)).filter((v) => QUEUE.has(v.match.workflowStatus));
    return Response.json({ matches });
  } catch (err) {
    return handleRouteError(err);
  }
}
