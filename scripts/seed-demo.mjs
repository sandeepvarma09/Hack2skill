// Seeds 4 clearly marked DEMO reports through the REAL pipeline (API -> orchestrator
// -> Vision/Detective/Verification). Requires `npm run dev` running and photos in
// ../test-images named with: bag (x2, or 1 reused), wallet, bottle.
// Idempotent: existing demo_key rows are skipped. Usage: npm run seed:demo
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { loadEnv } from "./env.mjs";

const BASE = process.env.SEED_BASE_URL ?? "http://localhost:3000";
const env = loadEnv(["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "ADMIN_PASSCODE", "GEMINI_API_KEY"]);
const service = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const DIR = join(process.cwd(), "..", "test-images");
const MIME = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
const files = readdirSync(DIR).filter((f) => MIME[extname(f).toLowerCase()]).sort();
const find = (re) => files.filter((f) => re.test(f.toLowerCase()));
const bags = find(/bag|backpack|laptop/);
const wallet = find(/wallet|purse/)[0];
const bottle = find(/bottle|flask/)[0];
const missing = [!bags.length && "a laptop bag photo (filename containing 'bag')", !wallet && "a wallet photo ('wallet')", !bottle && "a water bottle photo ('bottle')"].filter(Boolean);
if (missing.length) {
  console.error(`Missing photos in ${DIR}:\n - ${missing.join("\n - ")}`);
  process.exit(1);
}
if (bags.length < 2) console.warn("Only one bag photo found: the FOUND bag reuses it (a second photo of the bag is better).");

const hoursAgo = (h) => new Date(Date.now() - h * 3_600_000).toISOString();
const RECORDS = [
  {
    demoKey: "demo-lost-laptop-bag",
    photo: bags[0],
    fields: {
      type: "lost",
      itemName: "Black laptop bag",
      category: "bags",
      colour: "Black",
      brand: "",
      location: "Central Library, 2nd floor reading hall",
      occurredAt: hoursAgo(26),
      description: "Black laptop bag with a padded sleeve and a front zip pocket. Left it near the study desks by the window.",
      privateDetails:
        "Inside the laptop sleeve there is a blue Spider-Man sticker. The front pocket holds a library card in the name Ananya and a silver USB drive.",
    },
  },
  {
    demoKey: "demo-found-laptop-bag",
    photo: bags[1] ?? bags[0],
    fields: {
      type: "found",
      itemName: "Dark laptop backpack",
      category: "bags",
      colour: "Black",
      brand: "",
      location: "Library 2nd floor",
      occurredAt: hoursAgo(22),
      description: "Found a black laptop backpack under a desk in the library reading area. Front zip pocket, padded straps.",
    },
  },
  {
    demoKey: "demo-lost-wallet",
    photo: wallet,
    fields: {
      type: "lost",
      itemName: "Brown leather wallet",
      category: "wallets_cards",
      colour: "Brown",
      brand: "",
      location: "Main cafeteria",
      occurredAt: hoursAgo(30),
      description: "Brown bifold leather wallet, lost near the cafeteria counter at lunch.",
      privateDetails: "Contains a metro card and a photo of a golden retriever behind the ID window.",
    },
  },
  {
    demoKey: "demo-found-water-bottle",
    photo: bottle,
    fields: {
      type: "found",
      itemName: "Steel water bottle",
      category: "other",
      colour: "Silver",
      brand: "",
      location: "Sports complex changing room",
      occurredAt: hoursAgo(5),
      description: "Metal water bottle left on a bench in the sports complex changing room.",
    },
  },
];

const login = await fetch(`${BASE}/api/admin/session`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ passcode: env.ADMIN_PASSCODE }),
});
if (!login.ok) throw new Error(`Admin login failed (${login.status}). Is the dev server running at ${BASE}?`);
const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0];

const ids = {};
for (const rec of RECORDS) {
  const { data: existing } = await service.from("items").select("id").eq("demo_key", rec.demoKey).maybeSingle();
  if (existing) {
    ids[rec.demoKey] = existing.id;
    console.log(`skip   ${rec.demoKey} (already seeded)`);
    continue;
  }
  const fd = new FormData();
  for (const [k, v] of Object.entries(rec.fields)) fd.set(k, v);
  fd.set("demoKey", rec.demoKey);
  const bytes = readFileSync(join(DIR, rec.photo));
  fd.set("image", new Blob([bytes], { type: MIME[extname(rec.photo).toLowerCase()] }), rec.photo);
  const t = Date.now();
  const res = await fetch(`${BASE}/api/reports`, { method: "POST", body: fd, headers: { Cookie: cookie } });
  const body = await res.json();
  if (!res.ok) throw new Error(`${rec.demoKey}: ${res.status} ${body.error ?? ""}`);
  ids[rec.demoKey] = body.item.id;
  const a = body.analysis;
  console.log(
    `create ${rec.demoKey} (${rec.photo}) in ${Date.now() - t} ms\n       vision: ${
      a?.status === "completed" ? `${a.result.object_type} | ${a.result.color.join("/")} | brand ${a.result.brand} | confidence ${a.result.confidence}` : `FAILED ${a?.error?.message}`
    }\n       steps: ${body.steps.map((s) => `${s.agent}:${s.status}`).join(", ")}`,
  );
  if (body.claimCode) {
    writeFileSync(`.demo-claim.local`, `${rec.demoKey}=${body.claimCode}\n`, { flag: "a" });
    console.log(`       claim code: ${body.claimCode}  (also saved to .demo-claim.local, git-ignored)`);
  }
}

const { data: matches } = await service
  .from("matches")
  .select("lost_item_id, found_item_id, matching_score, confidence_label, workflow_status")
  .or(Object.values(ids).map((id) => `lost_item_id.eq.${id},found_item_id.eq.${id}`).join(","));
const name = Object.fromEntries(Object.entries(ids).map(([k, v]) => [v, k]));
console.log("\nMatches involving demo records:");
for (const m of matches ?? []) {
  console.log(`  ${name[m.lost_item_id] ?? m.lost_item_id} <-> ${name[m.found_item_id] ?? m.found_item_id}: ${m.matching_score} (${m.confidence_label}) ${m.workflow_status}`);
}
const bag = (matches ?? []).find((m) => m.lost_item_id === ids["demo-lost-laptop-bag"] && m.found_item_id === ids["demo-found-laptop-bag"]);
const crossed = (matches ?? []).filter(
  (m) =>
    (m.lost_item_id === ids["demo-lost-wallet"] && m.found_item_id === ids["demo-found-laptop-bag"]) ||
    (m.lost_item_id === ids["demo-lost-laptop-bag"] && m.found_item_id === ids["demo-found-water-bottle"]),
);
console.log(`\nBag vs bag: ${bag ? `${bag.matching_score} -> ${bag.workflow_status}` : "NOT MATCHED"}`);
console.log(`Wallet/bottle matched with a bag: ${crossed.length ? crossed.map((m) => m.matching_score).join(", ") : "no"}`);
