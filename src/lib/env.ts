import { z } from "zod";

/** Default Gemini model; the single place it is defined. Override with GEMINI_MODEL. */
export const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";
/** Stable model tried when the primary is overloaded (429/5xx). Override with GEMINI_FALLBACK_MODEL. */
export const DEFAULT_GEMINI_FALLBACK_MODEL = "gemini-3.5-flash-lite";

export class SupabaseNotConfiguredError extends Error {
  constructor(missing: string[]) {
    super(`Supabase is not configured. Set ${missing.join(", ")} in .env.local and restart the dev server.`);
    this.name = "SupabaseNotConfiguredError";
  }
}

const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
});

const serverSchema = publicSchema.extend({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
});

function parse<T extends z.ZodType>(schema: T, values: Record<string, string | undefined>): z.infer<T> {
  const result = schema.safeParse(values);
  if (!result.success) {
    throw new SupabaseNotConfiguredError([...new Set(result.error.issues.map((i) => String(i.path[0])))]);
  }
  return result.data;
}

/** Anon key; newer Supabase dashboards call it the "publishable" key. */
function anonKey(): string | undefined {
  return process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || undefined;
}

/** Browser-safe values. NEXT_PUBLIC_* must be read literally so Next.js can inline them. */
export function getPublicEnv() {
  return parse(publicSchema, {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey(),
  });
}

const geminiSchema = z.object({
  GEMINI_API_KEY: z.string().min(10),
  GEMINI_MODEL: z.string().min(1).optional(),
  GEMINI_FALLBACK_MODEL: z.string().min(1).optional(),
});

/** Gemini settings, or null when the key is missing. Server only. */
export function getGeminiEnv(): { apiKey: string; model: string; fallbackModel: string } | null {
  if (typeof window !== "undefined") throw new Error("getGeminiEnv() must not run in the browser");
  const result = geminiSchema.safeParse({
    GEMINI_API_KEY: process.env.GEMINI_API_KEY || undefined,
    GEMINI_MODEL: process.env.GEMINI_MODEL || undefined,
    GEMINI_FALLBACK_MODEL: process.env.GEMINI_FALLBACK_MODEL || undefined,
  });
  if (!result.success) return null;
  return {
    apiKey: result.data.GEMINI_API_KEY,
    model: result.data.GEMINI_MODEL ?? DEFAULT_GEMINI_MODEL,
    fallbackModel: result.data.GEMINI_FALLBACK_MODEL ?? DEFAULT_GEMINI_FALLBACK_MODEL,
  };
}

/** Admin passcode (server only), or null when unset/too short. */
export function getAdminPasscode(): string | null {
  if (typeof window !== "undefined") throw new Error("getAdminPasscode() must not run in the browser");
  const value = process.env.ADMIN_PASSCODE?.trim();
  return value && value.length >= 8 ? value : null;
}

/** Server-only values, including the service-role key. */
export function getServerEnv() {
  if (typeof window !== "undefined") throw new Error("getServerEnv() must not run in the browser");
  return parse(serverSchema, {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey(),
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  });
}
