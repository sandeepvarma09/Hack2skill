// Run: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { ApiError } from "@google/genai";
import { withModelFallback } from "../src/lib/agents/gemini-call.ts";
import {
  aggregate,
  afterFailedAttempt,
  checkAnswer,
  checkAttemptAllowed,
  leaksPublicInfo,
  normalizeAnswer,
} from "../src/lib/verification/answers.ts";
import { TRANSITIONS, WORKFLOW_STATUSES, assertTransition, canTransition, itemStatusFor, mirrorsFor, shouldUpdateItem } from "../src/lib/agents/workflow.ts";
import { PUBLIC_ITEM_COLUMNS, PUBLIC_MATCH_COLUMNS, PUBLIC_QUESTION_COLUMNS, SECRET_COLUMN_NAMES } from "../src/lib/db/columns.ts";

test("normalisation ignores case, punctuation and spacing", () => {
  assert.equal(normalizeAnswer("  Blue SPIDER-MAN sticker!! "), "blue spider man sticker");
});

test("answer matching: exact, variant, fuzzy, partial, wrong", () => {
  assert.equal(checkAnswer("blue spider-man sticker", "Blue Spider-Man sticker"), "match");
  assert.equal(checkAnswer("spiderman", "Blue Spider-Man sticker", ["spiderman"]), "match");
  assert.equal(checkAnswer("a blue spidermn sticker", "Blue Spider-Man sticker"), "match");
  assert.equal(checkAnswer("its a sticker", "Blue Spider-Man sticker"), "no");
  assert.equal(checkAnswer("spider sticker", "Blue Spider-Man sticker"), "unsure");
  assert.equal(checkAnswer("red batman logo", "Blue Spider-Man sticker"), "no");
  assert.equal(checkAnswer("", "anything"), "no");
});

test("aggregate: pass, uncertain, fail", () => {
  assert.equal(aggregate(["match", "match", "match"]).outcome, "passed");
  assert.equal(aggregate(["match", "match", "no"]).outcome, "passed");
  assert.equal(aggregate(["match", "match", "unsure"]).outcome, "uncertain");
  assert.equal(aggregate(["match", "unsure", "no"]).outcome, "uncertain");
  assert.equal(aggregate(["match", "no", "no"]).outcome, "failed");
  assert.equal(aggregate([]).outcome, "uncertain");
});

test("empty keyword sets do not make different verification answers equivalent", () => {
  assert.equal(checkAnswer("the", "my"), "no");
  assert.equal(checkAnswer("7", "8"), "no");
  assert.equal(checkAnswer("7", "7"), "match");
});

test("attempt limits and cooldown", () => {
  const now = new Date("2026-12-08T10:00:00Z");
  let s = { attemptsUsed: 0, maxAttempts: 3, lockedUntil: null };
  assert.deepEqual(checkAttemptAllowed(s, now), { allowed: true });
  s = afterFailedAttempt(s, now);
  assert.equal(s.attemptsUsed, 1);
  assert.equal(checkAttemptAllowed(s, now).allowed, false);
  assert.equal(checkAttemptAllowed(s, now).reason, "locked");
  assert.equal(checkAttemptAllowed(s, new Date("2026-12-08T10:06:00Z")).allowed, true);
  s = { attemptsUsed: 3, maxAttempts: 3, lockedUntil: null };
  assert.equal(checkAttemptAllowed(s, now).reason, "exhausted");
});

test("questions whose answer is in public info are rejected", () => {
  const publicText = "Black HP laptop backpack with a guitar keychain. Central Library.";
  assert.equal(leaksPublicInfo("Guitar keychain", publicText), true);
  assert.equal(leaksPublicInfo("HP", publicText), true);
  assert.equal(leaksPublicInfo("Blue Spider-Man sticker inside the front flap", publicText), false);
  assert.equal(leaksPublicInfo("", publicText), true);
});

test("workflow transitions: legal and illegal", () => {
  assert.equal(canTransition("potential_match", "verification_pending"), true);
  assert.equal(canTransition("verification_pending", "verification_passed"), true);
  assert.equal(canTransition("verification_passed", "recovery_in_progress"), true);
  assert.equal(canTransition("recovery_in_progress", "recovered"), true);
  assert.equal(canTransition("potential_match", "recovered"), false);
  assert.equal(canTransition("verification_pending", "recovered"), false);
  assert.throws(() => assertTransition("recovered", "rejected"), /Illegal workflow transition/);
  assert.throws(() => assertTransition("rejected", "verification_pending"), /Illegal/);
  for (const s of WORKFLOW_STATUSES) assert.ok(Array.isArray(TRANSITIONS[s]));
});

test("each workflow state has consistent verification, recovery and item statuses", () => {
  const expected = {
    potential_match: ["pending", "not_started", null],
    verification_pending: ["in_progress", "not_started", "verifying"],
    verification_passed: ["verified", "not_started", "verifying"],
    manual_review: ["in_progress", "not_started", "verifying"],
    recovery_in_progress: ["verified", "in_progress", "verifying"],
    recovered: ["verified", "recovered", "recovered"],
    rejected: ["rejected", "cancelled", null],
  };

  for (const status of WORKFLOW_STATUSES) {
    const [verification, recovery, item] = expected[status];
    assert.deepEqual(mirrorsFor(status), { verification_status: verification, recovery_status: recovery }, status);
    assert.equal(itemStatusFor(status), item, status);
  }
});

test("staff review can lead to recovery, while terminal matches stay closed", () => {
  assertTransition("verification_pending", "manual_review");
  assertTransition("manual_review", "verification_passed");
  assertTransition("manual_review", "rejected");
  for (const terminal of ["recovered", "rejected"]) {
    for (const status of WORKFLOW_STATUSES) {
      assert.equal(canTransition(terminal, status), false, `${terminal} → ${status}`);
    }
  }
});

test("mirrors and item status never downgrade", () => {
  assert.deepEqual(mirrorsFor("recovered"), { verification_status: "verified", recovery_status: "recovered" });
  assert.deepEqual(mirrorsFor("manual_review"), { verification_status: "in_progress", recovery_status: "not_started" });
  assert.deepEqual(mirrorsFor("rejected"), { verification_status: "rejected", recovery_status: "cancelled" });
  assert.equal(itemStatusFor("verification_pending"), "verifying");
  assert.equal(itemStatusFor("rejected"), null);
  assert.equal(shouldUpdateItem("recovered", "verifying"), false);
  assert.equal(shouldUpdateItem("matched", "verifying"), true);
});

test("public column lists never include secret columns", () => {
  for (const cols of [PUBLIC_ITEM_COLUMNS, PUBLIC_MATCH_COLUMNS, PUBLIC_QUESTION_COLUMNS]) {
    const names = cols.split(",").map((c) => c.trim());
    for (const secret of SECRET_COLUMN_NAMES) assert.ok(!names.includes(secret), `${secret} leaked in ${cols}`);
  }
});

import { sanitize } from "../src/lib/agents/sanitize.ts";

test("agent logs omit sensitive fields with different naming conventions", () => {
  assert.deepEqual(
    sanitize({
      owner_notes: "private note",
      dataBase64: "image data",
      nested: { "Image-Bytes": [1, 2, 3], "Expected_Answer": "private answer", status: "completed" },
    }),
    { nested: { status: "completed" } },
  );
});

test("agent log sanitiser strips secrets at any depth", () => {
  const out = sanitize({
    item_id: "x",
    private_details: { ownerNotes: "blue sticker" },
    nested: { expected_answer: "blue", accepted_variants: ["b"], keep: 1, claimCode: "LF-ABCD-EFGH" },
    answers: [{ answer: "blue" }],
    note: "code LF-ABCD-EFGH used",
    apiKey: "secret",
    image: new Uint8Array([1, 2, 3]),
  });
  const text = JSON.stringify(out);
  for (const bad of ["private_details", "ownerNotes", "expected_answer", "accepted_variants", "claimCode", "answers", "apiKey", "LF-ABCD-EFGH", "blue sticker"]) {
    assert.ok(!text.includes(bad), `${bad} leaked: ${text}`);
  }
  assert.equal(out.item_id, "x");
  assert.equal(out.nested.keep, 1);
  assert.equal(out.image, "[binary omitted]");
});


test("Gemini reports the fallback model after model-not-found or capacity errors", async () => {
  for (const status of [404, 429, 503]) {
    const attempts = [];
    const result = await withModelFallback(
      { model: "primary", fallbackModel: "fallback" },
      async (model) => {
        attempts.push(model);
        if (model === "primary") throw new ApiError({ status, message: "test failure" });
        return "response";
      },
      { primaryMs: 1000, fallbackMs: 1000 },
    );
    assert.deepEqual(attempts, ["primary", "fallback"]);
    assert.deepEqual(result, { value: "response", model: "fallback" });
  }
});

test("Gemini does not retry invalid requests or rejected credentials", async () => {
  for (const status of [400, 401, 403]) {
    const attempts = [];
    const failure = new ApiError({ status, message: "test failure" });
    await assert.rejects(withModelFallback(
      { model: "primary", fallbackModel: "fallback" },
      async (model) => { attempts.push(model); throw failure; },
      { primaryMs: 1000, fallbackMs: 1000 },
    ), (error) => error === failure);
    assert.deepEqual(attempts, ["primary"]);
  }
});
