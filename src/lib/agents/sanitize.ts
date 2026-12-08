/**
 * Strips sensitive data before anything is written to agent_runs or shown in
 * an activity panel. Pure module (unit-tested).
 */
export const FORBIDDEN_KEYS = [
  "private_details",
  "privatedetails",
  "ownernotes",
  "expected_answer",
  "expectedanswer",
  "accepted_variants",
  "acceptedvariants",
  "answers",
  "answer",
  "claim_code",
  "claimcode",
  "claim_code_hash",
  "claimcodehash",
  "passcode",
  "api_key",
  "apikey",
  "key",
  "token",
  "secret",
  "bytes",
  "image_bytes",
  "data_base64",
];

const MAX_STRING = 300;
const MAX_ARRAY = 12;
const MAX_DEPTH = 4;

const normalise = (k: string) => k.toLowerCase().replace(/[^a-z]/g, "");
const forbiddenKeys = new Set(FORBIDDEN_KEYS.map(normalise));

export function sanitize(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value ?? null;
  if (typeof value === "string") {
    // Claim codes look like LF-XXXX-XXXX; never log them even inside text.
    const masked = value.replace(/LF-[A-Z0-9]{4}-[A-Z0-9]{4}/gi, "LF-****-****");
    return masked.length > MAX_STRING ? `${masked.slice(0, MAX_STRING)}…` : masked;
  }
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Uint8Array || (typeof Buffer !== "undefined" && Buffer.isBuffer(value))) return "[binary omitted]";
  if (depth >= MAX_DEPTH) return "[truncated]";
  if (Array.isArray(value)) return value.slice(0, MAX_ARRAY).map((v) => sanitize(v, depth + 1));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (forbiddenKeys.has(normalise(k))) continue;
      out[k] = sanitize(v, depth + 1);
    }
    return out;
  }
  return String(value);
}

export function sanitizeRecord(value: Record<string, unknown>): Record<string, unknown> {
  return sanitize(value) as Record<string, unknown>;
}
