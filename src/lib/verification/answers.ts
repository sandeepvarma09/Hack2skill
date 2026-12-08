/**
 * Deterministic answer checking for ownership verification. Pure (no I/O).
 * Runs only on the server: expected answers never reach the browser.
 */

export type AnswerVerdict = "match" | "no" | "unsure";
export type VerificationOutcome = "passed" | "failed" | "uncertain";

const FILLER = new Set(
  "a an the and or of in on at to for with is was it its my it's there has have had i me this that one some".split(" "),
);

export function normalizeAnswer(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function answerTokens(text: string): Set<string> {
  return new Set(
    normalizeAnswer(text)
      .split(" ")
      .filter((t) => t.length > 1 && !FILLER.has(t))
      .map((t) => (t.length > 3 && t.endsWith("s") && !t.endsWith("ss") ? t.slice(0, -1) : t)),
  );
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const curr = [i];
    for (let j = 1; j <= b.length; j++) {
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = curr;
  }
  return prev[b.length];
}

function similarity(a: string, b: string): number {
  const max = Math.max(a.length, b.length);
  return max === 0 ? 1 : 1 - levenshtein(a, b) / max;
}

/** Share of the expected answer's key words present in the given answer (with typo tolerance). */
function recall(given: Set<string>, expected: Set<string>): number {
  if (expected.size === 0) return 0;
  let hit = 0;
  for (const e of expected) {
    if (given.has(e) || [...given].some((g) => g.length > 3 && similarity(g, e) >= 0.8)) hit++;
  }
  return hit / expected.size;
}

export function checkAnswer(given: string, expected: string, variants: string[] = []): AnswerVerdict {
  const g = normalizeAnswer(given);
  if (!g) return "no";
  const givenTokens = answerTokens(given);
  const givenKeywords = [...givenTokens].join("");
  let best = 0;
  for (const candidate of [expected, ...variants]) {
    const c = normalizeAnswer(candidate);
    if (!c) continue;
    if (g === c || similarity(g, c) >= 0.85) return "match";
    // Same key words written without spaces or with a small typo ("spidermn" vs "spider man").
    const candidateTokens = answerTokens(candidate);
    if (givenKeywords && similarity(givenKeywords, [...candidateTokens].join("")) >= 0.85) return "match";
    best = Math.max(best, recall(givenTokens, candidateTokens));
  }
  if (best >= 0.75) return "match";
  if (best >= 0.4) return "unsure";
  return "no";
}

/** Combines per-question verdicts. Requires ~2/3 clear matches to pass. */
export function aggregate(verdicts: AnswerVerdict[]): { outcome: VerificationOutcome; score: number } {
  const n = verdicts.length;
  if (n === 0) return { outcome: "uncertain", score: 0 };
  const matches = verdicts.filter((v) => v === "match").length;
  const unsure = verdicts.filter((v) => v === "unsure").length;
  const score = Math.round(((matches + unsure * 0.5) / n) * 1000) / 1000;
  const needed = Math.ceil(n * (2 / 3));
  if (matches >= needed && unsure === 0) return { outcome: "passed", score };
  if (matches + unsure >= needed) return { outcome: "uncertain", score };
  return { outcome: "failed", score };
}

export const DEFAULT_MAX_ATTEMPTS = 3;
export const COOLDOWN_MINUTES = 5;

export interface AttemptState {
  attemptsUsed: number;
  maxAttempts: number;
  lockedUntil: string | null;
}

export type AttemptCheck = { allowed: true } | { allowed: false; reason: "locked" | "exhausted"; retryAt?: string };

export function checkAttemptAllowed(state: AttemptState, now: Date): AttemptCheck {
  if (state.attemptsUsed >= state.maxAttempts) return { allowed: false, reason: "exhausted" };
  if (state.lockedUntil && Date.parse(state.lockedUntil) > now.getTime()) {
    return { allowed: false, reason: "locked", retryAt: state.lockedUntil };
  }
  return { allowed: true };
}

/** State after a failed attempt: counts it and starts a cooldown. */
export function afterFailedAttempt(state: AttemptState, now: Date): AttemptState {
  return {
    ...state,
    attemptsUsed: state.attemptsUsed + 1,
    lockedUntil: new Date(now.getTime() + COOLDOWN_MINUTES * 60_000).toISOString(),
  };
}

/**
 * True when an expected answer is guessable from public information
 * (most of its key words already appear in the public text).
 */
export function leaksPublicInfo(expectedAnswer: string, publicText: string): boolean {
  const expected = answerTokens(expectedAnswer);
  if (expected.size === 0) return true;
  return recall(answerTokens(publicText), expected) >= 0.6;
}
