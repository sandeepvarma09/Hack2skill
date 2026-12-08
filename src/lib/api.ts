import { z } from "zod";
import { SupabaseNotConfiguredError } from "@/lib/env";
import { DbError } from "@/lib/db/items";
import { WorkflowError } from "@/lib/agents/workflow";
import { isAdmin } from "@/lib/auth/admin";

export function jsonError(status: number, error: string, details?: unknown) {
  return Response.json({ error, ...(details ? { details } : {}) }, { status, headers: { "Cache-Control": "no-store" } });
}

/** Maps known errors to JSON responses; hides unexpected error text. */
export function handleRouteError(err: unknown) {
  if (err instanceof SupabaseNotConfiguredError) return jsonError(503, "Storage is unavailable");
  if (err instanceof DbError) {
    console.error("Database request failed", { status: err.status });
    const message = err.status === 404 ? "Resource not found" : "Storage request could not be completed";
    return jsonError(err.status, message);
  }
  if (err instanceof WorkflowError) return jsonError(409, `This action is not allowed while the match is ${err.from.replace(/_/g, " ")}`);
  console.error("Unhandled route error", { kind: err instanceof Error ? err.constructor.name : typeof err });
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
