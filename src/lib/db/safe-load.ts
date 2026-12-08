import { SupabaseNotConfiguredError } from "@/lib/env";

export type LoadResult<T> =
  | { ok: true; data: T }
  | { ok: false; notConfigured: boolean; message: string };

/**
 * Runs a data loader for a server component and turns failures into a value
 * the page can render. Call `await connection()` BEFORE this, outside of it,
 * so Next.js prerender signals are never swallowed.
 */
export async function safeLoad<T>(load: () => Promise<T>): Promise<LoadResult<T>> {
  try {
    return { ok: true, data: await load() };
  } catch (err) {
    if (err instanceof SupabaseNotConfiguredError) return { ok: false, notConfigured: true, message: err.message };
    console.error(err);
    return { ok: false, notConfigured: false, message: err instanceof Error ? err.message : "Unknown error" };
  }
}
