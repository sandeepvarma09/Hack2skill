import { z } from "zod";
import { SupabaseNotConfiguredError } from "@/lib/env";
import { DbError } from "@/lib/db/items";
import { WorkflowError } from "@/lib/agents/workflow";
import { isAdmin } from "@/lib/auth/admin";

export function jsonError(status: number, error: string, details?: unknown) {
  return Response.json({ error, ...(details ? { details } : {}) }, { status });
}

/** Maps known errors to JSON responses; hides unexpected error text. */
export function handleRouteError(err: unknown) {
  if (err instanceof SupabaseNotConfiguredError) return jsonError(503, err.message);
  if (err instanceof DbError) return jsonError(err.status, err.message);
  if (err instanceof WorkflowError) return jsonError(409, `This action is not allowed while the match is ${err.from.replace(/_/g, " ")}`);
  console.error(err);
  return jsonError(500, "Unexpected server error");
}

export const uuidSchema = z.uuid();

/** Returns a 401 response unless the request carries a valid admin session cookie. */
export async function requireAdmin(): Promise<Response | null> {
  return (await isAdmin()) ? null : jsonError(401, "Admin login required");
}

export function clientKey(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}
