// Shared helpers for local scripts. Reads .env and .env.local; never prints values.
import { existsSync, readFileSync } from "node:fs";

function parse(file) {
  if (!existsSync(file)) return {};
  return Object.fromEntries(
    readFileSync(file, "utf8")
      .split(/\r?\n/)
      .filter((l) => /^[A-Z_]+=/.test(l))
      .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")])
      .filter(([, v]) => v !== ""),
  );
}

/** Same precedence as Next.js: .env.local overrides .env. */
export function loadEnv(required = []) {
  const env = { ...parse(".env"), ...parse(".env.local") };
  env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const missing = required.filter((k) => !env[k]);
  if (missing.length) throw new Error(`Missing in .env / .env.local: ${missing.join(", ")}`);
  return env;
}
