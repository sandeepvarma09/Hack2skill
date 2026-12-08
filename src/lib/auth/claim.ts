import { createHash, randomInt, timingSafeEqual } from "node:crypto";

/**
 * Claim codes: a hackathon-grade stand-in for user accounts. The lost-item
 * reporter receives the code once; only its SHA-256 hash is stored (in the
 * private table). Finders never see it.
 */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I

export function generateClaimCode(): string {
  const pick = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return `LF-${pick()}-${pick()}`;
}

export function hashClaimCode(code: string): string {
  return createHash("sha256").update(code.trim().toUpperCase()).digest("hex");
}

export function claimCodeMatches(code: string, storedHash: string | null): boolean {
  if (!storedHash || !code) return false;
  const a = Buffer.from(hashClaimCode(code), "hex");
  const b = Buffer.from(storedHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** True when `code` is the claim code of the match's LOST report. Server only. */
export async function claimCodeValidForMatch(lostItemId: string, code: string | null): Promise<boolean> {
  if (!code || code.length > 40) return false;
  const { getPrivateRecord } = await import("@/lib/db/items");
  const record = await getPrivateRecord(lostItemId);
  return claimCodeMatches(code, record?.claimCodeHash ?? null);
}
