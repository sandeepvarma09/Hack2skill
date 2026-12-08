// Runs supabase/migrations/*.sql in order against the Supabase project.
// Needs ONE of these in .env / .env.local (never printed):
//   SUPABASE_DB_URL (or DATABASE_URL): Postgres connection string, run with psql
//   SUPABASE_ACCESS_TOKEN: personal access token, run via the Supabase Management API
// Migrations are idempotent. Nothing is dropped or deleted. Stops at the first error.
// Usage: npm run db:migrate            (or: node scripts/migrate.mjs --verify-only)
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { loadEnv } from "./env.mjs";

const env = loadEnv(["NEXT_PUBLIC_SUPABASE_URL"]);
const VERIFY_ONLY = process.argv.includes("--verify-only");
const dbUrl = env.SUPABASE_DB_URL || env.DATABASE_URL;
const token = env.SUPABASE_ACCESS_TOKEN;
const ref = new URL(env.NEXT_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
const mask = (s) => String(s).replace(/postgres(ql)?:\/\/[^\s"']+/g, "postgres://***").replace(/sbp_[A-Za-z0-9]+/g, "sbp_***");

function findPsql() {
  const candidates = ["psql", ...["18", "17", "16", "15"].map((v) => `C:/Program Files/PostgreSQL/${v}/bin/psql.exe`)];
  for (const c of candidates) {
    const r = spawnSync(c, ["--version"], { encoding: "utf8" });
    if (r.status === 0) return c;
  }
  return null;
}

let runSql;
if (dbUrl) {
  const psql = findPsql();
  if (!psql) throw new Error("SUPABASE_DB_URL is set but psql was not found. Install PostgreSQL client tools.");
  runSql = async (sql, { single = true } = {}) => {
    const args = ["-d", dbUrl, "-v", "ON_ERROR_STOP=1", "-X", "-q", "-A", "-t", "-F", "\t", ...(single ? ["-1"] : []), "-c", sql];
    const r = spawnSync(psql, args, { encoding: "utf8", env: { ...process.env, PGCONNECT_TIMEOUT: "15" } });
    if (r.status !== 0) throw new Error(mask(r.stderr || r.stdout || `psql exited ${r.status}`).trim());
    return r.stdout
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .map((l) => l.split("\t"));
  };
  console.log(`Using: Postgres connection string (psql), project ${ref}`);
} else if (token) {
  runSql = async (sql) => {
    const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query: sql }),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(mask(`Management API ${res.status}: ${text}`).slice(0, 500));
    const rows = JSON.parse(text);
    return Array.isArray(rows) ? rows.map((r) => Object.values(r).map(String)) : [];
  };
  console.log(`Using: Supabase Management API (access token), project ${ref}`);
} else {
  console.error(
    "No database credential found. Add ONE line to .env:\n" +
      "  SUPABASE_DB_URL=<Dashboard > Connect > Session pooler connection string, with [YOUR-PASSWORD] replaced>\n" +
      "  or SUPABASE_ACCESS_TOKEN=<https://supabase.com/dashboard/account/tokens>",
  );
  process.exit(2);
}

const TABLES = [
  "items",
  "item_private_details",
  "matches",
  "verification_questions",
  "verification_secrets",
  "verification_attempts",
  "recovery_events",
  "notifications",
  "agent_runs",
];
const tableList = TABLES.map((t) => `'${t}'`).join(",");

async function report(label) {
  const rows = await runSql(
    `select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and c.relname in (${tableList}) order by 1`,
  );
  const found = new Map(rows.map(([name, rls]) => [name, rls === "t" || rls === "true"]));
  console.log(`\n${label}:`);
  for (const t of TABLES) console.log(`  ${found.has(t) ? "✓" : "✗"} ${t}${found.has(t) ? `  RLS ${found.get(t) ? "on" : "OFF"}` : ""}`);
  return found;
}

await report("Before");

if (!VERIFY_ONLY) {
  const dir = join(process.cwd(), "supabase", "migrations");
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  for (const f of files) {
    const sql = readFileSync(join(dir, f), "utf8");
    try {
      await runSql(sql);
      console.log(`  ran ${f}`);
    } catch (err) {
      console.error(`  FAILED ${f}: ${err.message}`);
      process.exit(1);
    }
  }
  await runSql("notify pgrst, 'reload schema';", { single: false });
  console.log("  PostgREST schema cache reload requested");
}

const after = await report("After");
const policies = await runSql(
  `select tablename, policyname from pg_policies where schemaname = 'public' and tablename in (${tableList}) order by 1, 2`,
);
console.log("\nPolicies:");
for (const [t, p] of policies) console.log(`  ${t}: ${p}`);
if (policies.length === 0) console.log("  (none)");
const bucket = await runSql(
  `select id, public::text, file_size_limit::text, array_to_string(allowed_mime_types, ',') from storage.buckets where id = 'item-images'`,
);
console.log("\nBucket item-images:", bucket.length ? `public=${bucket[0][1]} limit=${bucket[0][2]} types=${bucket[0][3]}` : "MISSING");

const missing = TABLES.filter((t) => !after.has(t));
const rlsOff = TABLES.filter((t) => after.has(t) && !after.get(t));
const ok = missing.length === 0 && rlsOff.length === 0 && bucket.length === 1;
console.log(ok ? "\nSchema OK" : `\nSchema problems: missing=[${missing}] rlsOff=[${rlsOff}] bucket=${bucket.length}`);
process.exitCode = ok ? 0 : 1;
if (!existsSync(".env") && !existsSync(".env.local")) console.warn("No env files found");
