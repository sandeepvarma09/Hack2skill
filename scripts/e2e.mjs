// End-to-end test against the running dev server and Supabase. Use --manual without Gemini.
// Usage: npm run dev (in another terminal), then: node scripts/e2e.mjs [--keep]
// Reads .env.local itself; never prints key values. Cleans up test data unless --keep.
import { readFileSync, readdirSync } from "node:fs";
import { join, extname } from "node:path";
import zlib from "node:zlib";
import { createClient } from "@supabase/supabase-js";
import { loadEnv } from "./env.mjs";

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const IMAGES_DIR = join(process.cwd(), "..", "test-images");
const KEEP = process.argv.includes("--keep");
const MANUAL = process.argv.includes("--manual");

const env = loadEnv([
  "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "ADMIN_PASSCODE",
  ...(MANUAL ? [] : ["GEMINI_API_KEY"]),
]);
const service = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const anon = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });

const results = [];
const created = [];
function record(step, pass, info = "") {
  results.push({ step, result: pass ? "PASS" : "FAIL", info: String(info).slice(0, 140) });
  console.log(`${pass ? "PASS" : "FAIL"}  ${step}${info ? `  — ${String(info).slice(0, 140)}` : ""}`);
}
const SECRET_KEYS = ["private_details", "privateDetails", "ownerNotes", "claim_code_hash", "expected_answer", "accepted_variants"];
const leaks = (text) => SECRET_KEYS.filter((k) => text.includes(k));

const MIME = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
const SYNTHETIC = MANUAL || process.argv.includes("--synthetic");

/** Solid-colour PNG test fixture (only with --synthetic; never used as demo data). */
function solidPng(r, g, b, size = 64) {
  const crc = (buf) => zlib.crc32(buf) >>> 0;
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: size }, () => [r, g, b]).flat())]);
  const raw = Buffer.concat(Array.from({ length: size }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const images = SYNTHETIC
  ? [
      { name: "synthetic-black.png", type: "image/png", bytes: solidPng(20, 20, 20) },
      { name: "synthetic-silver.png", type: "image/png", bytes: solidPng(190, 190, 195) },
    ]
  : readdirSync(IMAGES_DIR)
      .filter((f) => MIME[extname(f).toLowerCase()])
      .sort()
      .map((f) => ({ name: f, type: MIME[extname(f).toLowerCase()], bytes: readFileSync(join(IMAGES_DIR, f)) }));
if (images.length < 2) throw new Error(`Need at least 2 images in ${IMAGES_DIR} (or run with --synthetic)`);

// With synthetic fixtures the report text is fixed (vision output of a solid colour is not meaningful).
const FIXED = {
  bag: { category: "bags", object_type: "Laptop backpack", color: ["Black"], brand: "Unknown", distinguishing_features: ["Front zip pocket", "Padded shoulder straps"] },
  bottle: { category: "other", object_type: "Water bottle", color: ["Silver"], brand: "Unknown", distinguishing_features: ["Screw cap"] },
};

async function api(path, init = {}) {
  const res = await fetch(BASE + path, init);
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, text, json, headers: res.headers };
}

async function analyse(img) {
  const fd = new FormData();
  fd.set("image", new Blob([img.bytes], { type: img.type }), img.name);
  return api("/api/vision/analyze", { method: "POST", body: fd });
}

// Exercise the public report flow without a staff or Google session.
async function report(img, fields) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  fd.set("image", new Blob([img.bytes], { type: img.type }), img.name);
  const r = await api("/api/reports", { method: "POST", body: fd });
  if (r.json?.item?.id) created.push(r.json.item.id);
  return r;
}

const hoursAgo = (h) => new Date(Date.now() - h * 3_600_000).toISOString();

try {
  // ---------------------------------------------------------------- Phase 3
  const visions = [];
  if (MANUAL) {
    const vision = await analyse(images[0]);
    const disabled = vision.status === 503 && vision.json?.code === "not_configured";
    record("Manual mode confirms the server has no Gemini key", disabled, vision.status);
    if (!disabled) throw new Error("Run --manual against a dev server without GEMINI_API_KEY");
  }
  for (const img of MANUAL ? [] : images.slice(0, 3)) {
    const t = Date.now();
    const v = await analyse(img);
    visions.push(v.json?.data ?? null);
    record(
      `Vision: ${img.name}`,
      v.status === 200 && v.json?.ok === true,
      v.json?.ok ? `${v.json.data.object_type} | ${v.json.data.color.join("/")} | brand ${v.json.data.brand} | conf ${v.json.data.confidence} | ${Date.now() - t} ms | ${v.json.model}` : v.text,
    );
  }
  if (SYNTHETIC) {
    visions[0] = FIXED.bag;
    visions[1] = FIXED.bottle;
    visions[2] = null;
  }
  const a = visions[0];
  if (!a) throw new Error("Vision failed on first image; cannot continue");

  // ---------------------------------------------------------------- Phase 2/5: lost report
  const PRIVATE = "Inside the front pocket there is a yellow sticky note with the name Ravi. A small scratch shaped like an X is on the bottom.";
  const lost = await report(images[0], {
    type: "lost",
    itemName: a.object_type,
    category: a.category,
    colour: a.color.join(", "),
    brand: a.brand === "Unknown" ? "" : a.brand,
    location: "Central Library, 2nd floor reading hall",
    occurredAt: hoursAgo(6),
    description: `Lost my ${a.object_type.toLowerCase()} near the study desks. ${a.distinguishing_features.slice(0, 2).join(". ")}`,
    privateDetails: PRIVATE,
  });
  const lostId = lost.json?.item?.id;
  record("Guest creates LOST report (photo + private details)", lost.status === 201 && !!lostId, `status ${lost.status} id ${lostId}`);
  const guestDemo = await report(images[0], {
    demoKey: "demo-e2e-guest-check",
    type: "found",
    itemName: "Guest demo check",
    category: "other",
    colour: "Black",
    location: "Library",
    occurredAt: hoursAgo(1),
    description: "Check that guest reporting does not allow demo seeding.",
  });
  record("Guest cannot create a demo report", guestDemo.status === 401, guestDemo.status);
  record("Lost response has claim code", /^LF-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(lost.json?.claimCode ?? ""), "");
  record("Lost response has no private data", leaks(lost.text).length === 0, leaks(lost.text).join(","));
  const analysis = lost.json?.analysis;
  const expectedAnalysis = MANUAL
    ? analysis?.status === "failed" && analysis.error?.code === "not_configured"
    : analysis?.status === "completed";
  record(MANUAL ? "Guest report saved despite unavailable Vision" : "Vision saved on lost item", expectedAnalysis, `${lost.json?.analysis?.status} ${lost.json?.analysis?.model ?? lost.json?.analysis?.error?.message ?? ""}`);
  const claimCode = lost.json?.claimCode;

  // Image is publicly reachable
  const imgRes = await fetch(lost.json.item.imageUrl);
  record("Image URL loads", imgRes.ok, imgRes.status);

  // ---------------------------------------------------------------- found (same item, different words)
  const sameImg = images[2] ?? images[0];
  const b = visions[2] ?? a;
  const found = await report(sameImg, {
    type: "found",
    itemName: `${b.color[0] ?? ""} ${b.object_type}`.trim(),
    category: b.category,
    colour: b.color.join(", "),
    brand: "",
    location: "Library 2nd floor",
    occurredAt: hoursAgo(2),
    description: `Someone left this ${b.object_type.toLowerCase()} on a table in the library. ${b.distinguishing_features.slice(0, 1).join(". ")}`,
  });
  const foundId = found.json?.item?.id;
  record("Guest creates FOUND report (same item)", found.status === 201 && !!foundId, `matches ${found.json?.matching?.count}; verification started ${found.json?.verificationStarted}`);
  record("Found response has no claim code", !found.json?.claimCode, "");

  // ---------------------------------------------------------------- different item
  const other = visions[1];
  const diff = await report(images[1], {
    type: "found",
    itemName: other?.object_type ?? "Unrelated item",
    category: other?.category ?? "other",
    colour: other?.color?.join(", ") ?? "Unknown",
    brand: "",
    location: "Sports complex changing room",
    occurredAt: hoursAgo(1),
    description: `Found a ${(other?.object_type ?? "item").toLowerCase()} near the lockers after practice.`,
  });
  const diffId = diff.json?.item?.id;
  record("Create FOUND report (different item)", diff.status === 201, `status ${diff.status}`);

  // ---------------------------------------------------------------- Phase 4: matching
  const m = await api(`/api/reports/${lostId}/matches`);
  const pair = m.json?.matches?.find((v) => v.match.foundReportId === foundId);
  const diffPair = m.json?.matches?.find((v) => v.match.foundReportId === diffId);
  record("Similar pair matched", !!pair, pair ? `score ${pair.match.score} (${pair.match.confidenceLabel}), coverage ${pair.match.coverage}` : m.text);
  record("Different item not matched (or low)", !diffPair || diffPair.match.score < 50, diffPair ? `score ${diffPair.match.score}` : "no match saved");
  record("Matches API leaks nothing", leaks(m.text).length === 0, leaks(m.text).join(","));
  if (!pair) throw new Error("No match for the similar pair; cannot test verification");
  const matchId = pair.match.id;
  record("Workflow: verification started", pair.match.workflowStatus === "verification_pending", pair.match.workflowStatus);

  // Admin login
  const unauth = await api(`/api/reports/${lostId}/status`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: '{"status":"open"}' });
  record("Status change without admin -> 401", unauth.status === 401, unauth.status);
  const login = await api("/api/admin/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ passcode: env.ADMIN_PASSCODE }) });
  const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0];
  record("Admin login", login.status === 200 && cookie.startsWith("lf_admin="), login.status);
  const admin = { Cookie: cookie, "Content-Type": "application/json" };

  // Re-run matching: no duplicates, statuses kept
  await api(`/api/reports/${foundId}/match`, { method: "POST", headers: admin });
  const { count } = await service.from("matches").select("id", { count: "exact", head: true }).eq("lost_item_id", lostId).eq("found_item_id", foundId);
  record("Re-run matching: no duplicate", count === 1, `rows ${count}`);
  const after = await api(`/api/reports/${lostId}/matches`);
  record("Re-run keeps workflow status", after.json?.matches?.find((v) => v.match.id === matchId)?.match.workflowStatus === "verification_pending", "");

  // ---------------------------------------------------------------- Phase 5: verification
  const noCode = await api(`/api/matches/${matchId}/verification`);
  record("Questions without claim code -> 403", noCode.status === 403, noCode.status);
  const q = await api(`/api/matches/${matchId}/verification`, { headers: { "x-claim-code": claimCode } });
  const questions = q.json?.questions ?? [];
  record("Questions with claim code", q.status === 200 && questions.length > 0, questions.map((x) => x.question).join(" | "));
  const { data: secretRows } = await service.from("verification_questions").select("id, generated_by, verification_secrets(expected_answer, accepted_variants)").eq("match_id", matchId);
  const secretOf = (id) => {
    const row = secretRows.find((r) => r.id === id);
    const s = Array.isArray(row.verification_secrets) ? row.verification_secrets[0] : row.verification_secrets;
    return s.expected_answer;
  };
  const answerTexts = secretRows.map((r) => secretOf(r.id));
  if (MANUAL) {
    record("Manual mode uses one private ownership question", secretRows.length === 1 && secretRows[0].generated_by === "template", secretRows.length);
  }
  record("Question response contains NO expected answers", answerTexts.every((ans) => !q.text.toLowerCase().includes(ans.toLowerCase())) && leaks(q.text).length === 0, `generated_by ${secretRows[0]?.generated_by}`);

  const submit = (answers) =>
    api(`/api/matches/${matchId}/verification/answers`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ claimCode, answers }),
    });
  const wrong = await submit(questions.map((x) => ({ questionId: x.id, answer: "purple umbrella" })));
  record("Wrong answers -> failed", wrong.json?.result === "failed", `${wrong.json?.message} attemptsRemaining ${wrong.json?.attemptsRemaining}`);
  record("Wrong-answer response reveals no answers", answerTexts.every((ans) => !wrong.text.toLowerCase().includes(ans.toLowerCase())), "");
  const lockedTry = await submit(questions.map((x) => ({ questionId: x.id, answer: "purple umbrella" })));
  record("Immediate retry -> locked", lockedTry.status === 409 && lockedTry.json?.reason === "locked", lockedTry.json?.error);

  await service.from("matches").update({ locked_until: null }).eq("id", matchId); // simulate cooldown passing
  const right = await submit(questions.map((x) => ({ questionId: x.id, answer: secretOf(x.id) })));
  record("Correct answers -> passed", right.json?.result === "passed", right.json?.message);
  record("Workflow -> recovery_in_progress", right.json?.status === "recovery_in_progress", right.json?.status);

  const done = await api(`/api/admin/matches/${matchId}/recovered`, { method: "POST", headers: admin, body: "{}" });
  record("Admin marks returned", done.json?.status === "recovered", done.text);
  const { data: items } = await service.from("items").select("id, status").in("id", [lostId, foundId]);
  record("Both items recovered", items.length === 2 && items.every((i) => i.status === "recovered"), items.map((i) => i.status).join(","));
  const { count: ev } = await service.from("recovery_events").select("id", { count: "exact", head: true }).eq("match_id", matchId);
  const { count: nt } = await service.from("notifications").select("id", { count: "exact", head: true }).eq("match_id", matchId);
  record("Events + notifications recorded", ev >= 5 && nt >= 6, `events ${ev}, notifications ${nt}`);
  const illegal = await api(`/api/admin/matches/${matchId}/review`, { method: "POST", headers: admin, body: '{"decision":"approve"}' });
  record("Illegal transition after recovered -> 409", illegal.status === 409, illegal.json?.error);

  // ---------------------------------------------------------------- manual review path
  const lost2 = await report(images[1], {
    type: "lost",
    itemName: other?.object_type ?? "Item",
    category: other?.category ?? "other",
    colour: other?.color?.join(", ") ?? "Unknown",
    location: "Sports complex changing room",
    occurredAt: hoursAgo(3),
    description: `Lost my ${(other?.object_type ?? "item").toLowerCase()} near the lockers after practice.`,
  });
  const m2 = (await api(`/api/reports/${lost2.json?.item?.id}/matches`)).json?.matches?.find((v) => v.match.foundReportId === diffId);
  record("No private details -> manual_review", m2?.match.workflowStatus === "manual_review", m2 ? `score ${m2.match.score}, ${m2.match.workflowStatus}` : "no match");
  if (m2) {
    const ap = await api(`/api/admin/matches/${m2.match.id}/review`, { method: "POST", headers: admin, body: '{"decision":"approve","note":"ID checked at desk"}' });
    record("Admin approve -> recovery_in_progress", ap.json?.status === "recovery_in_progress", ap.json?.status ?? ap.text);
  }

  // ---------------------------------------------------------------- agent activity log
  const { data: runs } = await service.from("agent_runs").select("agent, operation, status, input_summary, output_summary, error").in("item_id", created);
  const runText = JSON.stringify(runs ?? []);
  const agentsSeen = [...new Set((runs ?? []).map((r) => r.agent))].sort().join(",");
  record("Agent runs recorded for all agents", ["detective", "orchestrator", "verification", "vision"].every((a) => agentsSeen.includes(a)), agentsSeen);
  const { data: recRuns } = await service.from("agent_runs").select("agent").eq("match_id", matchId).eq("agent", "recovery");
  record("Recovery agent runs recorded", (recRuns ?? []).length >= 2, `${(recRuns ?? []).length} rows`);
  const sensitive = [...leaks(runText), ...(claimCode && runText.includes(claimCode) ? ["claim code"] : []), ...answerTexts.filter((t) => runText.toLowerCase().includes(t.toLowerCase())), ...(runText.includes(PRIVATE.slice(0, 30)) ? ["private notes"] : [])];
  record("Agent runs contain no sensitive data", sensitive.length === 0, sensitive.join(","));

  // ---------------------------------------------------------------- RLS with anon key only
  for (const table of ["item_private_details", "matches", "verification_questions", "verification_secrets", "verification_attempts", "recovery_events", "notifications", "agent_runs"]) {
    const { data, error } = await anon.from(table).select("*").limit(5);
    record(`Anon cannot read ${table}`, !!error || (data ?? []).length === 0, error ? error.message : `${data.length} rows`);
  }
  const { data: pub } = await anon.from("items").select("id").limit(1);
  record("Anon CAN read public items", (pub ?? []).length > 0, "");
  const ins = await anon.from("items").insert({ item_type: "lost", item_name: "hack", category: "other", description: "should be blocked", color: "x", location: "x", reported_at: new Date().toISOString() });
  record("Anon cannot insert items", !!ins.error, ins.error?.message);
  const upd = await anon.from("items").update({ status: "closed" }).eq("id", lostId).select("id");
  record("Anon cannot update items", !!upd.error || (upd.data ?? []).length === 0, upd.error?.message ?? `${upd.data?.length} rows`);
  const up = await anon.storage.from("item-images").upload(`hack/${Date.now()}.png`, images[0].bytes, { contentType: images[0].type });
  record("Anon cannot upload images", !!up.error, up.error?.message);
} catch (err) {
  record("Unexpected error", false, err instanceof Error ? err.message : err);
} finally {
  if (!KEEP && created.length) {
    const { data: rows } = await service.from("items").select("id, image_url").in("id", created);
    const paths = (rows ?? []).map((r) => r.image_url?.split("/object/public/item-images/")[1]).filter(Boolean);
    if (paths.length) await service.storage.from("item-images").remove(paths);
    await service.from("items").delete().in("id", created);
    console.log(`Cleaned up ${created.length} test reports and ${paths.length} images.`);
  }
  const failed = results.filter((r) => r.result === "FAIL").length;
  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  console.log(JSON.stringify(results));
  process.exitCode = failed ? 1 : 0;
}
