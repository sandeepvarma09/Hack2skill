// Configures Supabase Auth for Google sign-in via the Management API.
// Needs SUPABASE_ACCESS_TOKEN; enables Google when GOOGLE_OAUTH_CLIENT_ID and
// GOOGLE_OAUTH_CLIENT_SECRET are set. Never prints secret values.
// Usage: npm run auth:configure
import { loadEnv } from "./env.mjs";

const env = loadEnv(["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_ACCESS_TOKEN"]);
const ref = new URL(env.NEXT_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
const SITE = process.env.SITE_URL ?? "https://hacktoskill.vercel.app";
const allow = [
  "http://localhost:3000/**",
  `${SITE}/**`,
  "https://*-sricharan12-hubs-projects.vercel.app/**",
].join(",");

const body = { site_url: SITE, uri_allow_list: allow };
env.GOOGLE_OAUTH_CLIENT_ID ||= env.GOOGLE_CLIENT_ID;
env.GOOGLE_OAUTH_CLIENT_SECRET ||= env.GOOGLE_CLIENT_SECRET || env.GOOGLE_CLIENT_SECRECT;
const google = Boolean(env.GOOGLE_OAUTH_CLIENT_ID && env.GOOGLE_OAUTH_CLIENT_SECRET);
if (google) {
  Object.assign(body, {
    external_google_enabled: true,
    external_google_client_id: env.GOOGLE_OAUTH_CLIENT_ID,
    external_google_secret: env.GOOGLE_OAUTH_CLIENT_SECRET,
  });
}

const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/auth`, {
  method: "PATCH",
  headers: { Authorization: `Bearer ${env.SUPABASE_ACCESS_TOKEN}`, "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
const text = await res.text();
if (!res.ok) {
  console.error(`Failed (${res.status}): ${text.replace(/"external_google_secret":"[^"]*"/g, '"external_google_secret":"***"').slice(0, 300)}`);
  process.exit(1);
}
const cfg = JSON.parse(text);
console.log("site_url:", cfg.site_url);
console.log("redirect allow list:", cfg.uri_allow_list);
console.log("google provider enabled:", cfg.external_google_enabled === true, google ? "" : "(add GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET to .env and re-run)");
console.log(`Google redirect URI to register: https://${ref}.supabase.co/auth/v1/callback`);
