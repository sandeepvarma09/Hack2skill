import { z } from "zod";
import { REPORT_STATUSES } from "@/types";
import { reportSchema } from "@/lib/report-schema";
import { listItems } from "@/lib/db/items";
import { readImageField } from "@/lib/image-check";
import { handleRouteError, jsonError } from "@/lib/api";
import { runIntake } from "@/lib/agents/orchestrator";
import { isAdmin } from "@/lib/auth/admin";
import { getSessionUser } from "@/lib/auth/session";

// Vision + Detective + Verification can take several Gemini calls.
export const maxDuration = 90;

const listQuerySchema = z.object({
  type: z.enum(["lost", "found"]).optional(),
  status: z.enum(REPORT_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export async function GET(request: Request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const query = listQuerySchema.safeParse(params);
  if (!query.success) return jsonError(400, "Invalid query", z.flattenError(query.error).fieldErrors);

  try {
    return Response.json({ items: await listItems(query.data) });
  } catch (err) {
    return handleRouteError(err);
  }
}

/** Creates a report and runs the agent pipeline through the orchestrator. */
export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError(400, "Expected multipart/form-data");
  }

  const fields: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (key !== "image" && key !== "demoKey" && typeof value === "string") fields[key] = value;
  }
  const parsed = reportSchema.safeParse(fields);
  if (!parsed.success) return jsonError(400, "Invalid report", z.flattenError(parsed.error).fieldErrors);

  const read = await readImageField(form);
  if (!read.ok) return jsonError(read.status, read.error);

  // Reporting requires Google sign-in; staff (admin session) may report on someone's behalf.
  const [user, admin] = await Promise.all([getSessionUser(), isAdmin()]);
  if (!user && !admin) return jsonError(401, "Sign in with Google to submit a report");

  // Seeding demo records is admin-only (used by scripts/seed-demo.mjs).
  const demoKey = form.get("demoKey");
  const options: { demoKey?: string; userId?: string | null } = { userId: user?.id ?? null };
  if (typeof demoKey === "string" && demoKey) {
    if (!admin) return jsonError(401, "Admin login required to create demo records");
    if (!/^demo-[a-z0-9-]{1,40}$/.test(demoKey)) return jsonError(400, "Invalid demo key");
    options.demoKey = demoKey;
  }

  try {
    // Orchestrator: save -> Vision -> Detective -> Verification. Agent failures are reported, not fatal.
    const intake = await runIntake(parsed.data, read.image, options);
    return Response.json(
      {
        item: intake.report,
        analysis: intake.analysis,
        matching: { status: intake.steps.some((s) => s.agent === "detective" && s.status === "ok") ? "completed" : "failed", count: intake.matchesFound },
        verificationStarted: intake.verificationStarted,
        workflowId: intake.workflowId,
        steps: intake.steps,
        // Shown ONCE to the lost-item reporter; only its hash is stored.
        claimCode: intake.claimCode,
      },
      { status: 201 },
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
