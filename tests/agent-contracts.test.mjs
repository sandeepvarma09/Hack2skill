import assert from "node:assert/strict";
import { test } from "node:test";
import { sanitizeRecord } from "../src/lib/agents/sanitize.ts";
import { WORKFLOW_STATUSES, WorkflowError, assertTransition, isTerminal } from "../src/lib/agents/workflow.ts";
import { afterFailedAttempt, checkAttemptAllowed, leaksPublicInfo } from "../src/lib/verification/answers.ts";

const permitted = {
  potential_match: ["verification_pending", "manual_review", "rejected"],
  verification_pending: ["verification_passed", "manual_review", "rejected"],
  manual_review: ["verification_pending", "verification_passed", "rejected"],
  verification_passed: ["recovery_in_progress", "rejected"],
  recovery_in_progress: ["recovered", "rejected"],
  recovered: [],
  rejected: [],
};

test("every published match status has a transition expectation", () => {
  assert.deepEqual(Object.keys(permitted).sort(), [...WORKFLOW_STATUSES].sort());
});

for (const [from, allowed] of Object.entries(permitted)) {
  test("recovery transition contract from " + from, () => {
    assert.equal(isTerminal(from), allowed.length === 0);
    for (const to of WORKFLOW_STATUSES) {
      if (allowed.includes(to)) {
        assert.doesNotThrow(() => assertTransition(from, to));
      } else {
        assert.throws(() => assertTransition(from, to), { name: WorkflowError.name, from, to });
      }
    }
  });
}

test("verification rejects the last millisecond of cooldown and allows the exact expiry", () => {
  const retryAt = "2026-12-08T10:05:00.000Z";
  const state = { attemptsUsed: 1, maxAttempts: 3, lockedUntil: retryAt };
  assert.deepEqual(checkAttemptAllowed(state, new Date("2026-12-08T10:04:59.999Z")), {
    allowed: false, reason: "locked", retryAt,
  });
  assert.deepEqual(checkAttemptAllowed(state, new Date(retryAt)), { allowed: true });
});

test("the final failed attempt exhausts the allowance after cooldown expires", () => {
  const original = Object.freeze({ attemptsUsed: 2, maxAttempts: 3, lockedUntil: null });
  const next = afterFailedAttempt(original, new Date("2026-12-08T10:00:00.000Z"));
  assert.equal(next.attemptsUsed, 3);
  assert.equal(original.attemptsUsed, 2);
  assert.deepEqual(checkAttemptAllowed(next, new Date("2026-12-09T10:00:00.000Z")), {
    allowed: false, reason: "exhausted",
  });
});

test("verification excludes answers at the public-keyword overlap cutoff", () => {
  const answer = "purple astronomy sticker copper moon";
  assert.equal(leaksPublicInfo(answer, "purple sticker"), false);
  assert.equal(leaksPublicInfo(answer, "purple astronomy sticker"), true);
  assert.equal(leaksPublicInfo("", "public description"), true);
});

test("agent logging preserves result summaries while omitting ownership and binary data", () => {
  const entry = {
    stage: "vision", success: true, durationMs: 18,
    details: [{ expectedAnswer: "fixture", name: "backpack", preview: Uint8Array.of(1, 2) }],
  };
  assert.deepEqual(sanitizeRecord(entry), {
    stage: "vision", success: true, durationMs: 18,
    details: [{ name: "backpack", preview: "[binary omitted]" }],
  });
  assert.equal(entry.details[0].expectedAnswer, "fixture");
});

test("agent logging bounds array, string and object depth", () => {
  const text = "x".repeat(301);
  assert.deepEqual(sanitizeRecord({
    entries: Array.from({ length: 15 }, (_, index) => index),
    text,
    details: { first: { second: { third: { fourth: true } } } },
  }), {
    entries: Array.from({ length: 12 }, (_, index) => index),
    text: "x".repeat(300) + "…",
    details: { first: { second: { third: "[truncated]" } } },
  });
});
