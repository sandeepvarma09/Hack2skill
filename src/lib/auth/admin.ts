import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getAdminPasscode } from "@/lib/env";
import { getServiceClient } from "@/lib/supabase/server";

/**
 * Minimal admin auth (hackathon stand-in for real accounts): a shared
 * ADMIN_PASSCODE from server env. A successful login sets an httpOnly cookie
 * holding an HMAC derived from the passcode; changing the passcode logs
 * everyone out. Login and claim-code attempts are rate limited per IP
 * through a shared Supabase counter (see rateLimit below).
 */
export const ADMIN_COOKIE = "lf_admin";

function sessionToken(passcode: string): string {
  return createHmac("sha256", passcode).update("lf-admin-session-v1").digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function checkPasscode(input: string): string | null {
  const passcode = getAdminPasscode();
  if (!passcode) return null;
  return safeEqual(input, passcode) ? sessionToken(passcode) : null;
}

export async function isAdmin(): Promise<boolean> {
  const passcode = getAdminPasscode();
  if (!passcode) return false;
  const value = (await cookies()).get(ADMIN_COOKIE)?.value;
  return Boolean(value && safeEqual(value, sessionToken(passcode)));
}

const WINDOW_SECONDS = 60;
const MAX_PER_WINDOW = 5;

/**
 * Counts one attempt for `key` and returns false once the limit is exceeded.
 * Backed by the shared rate_limits table (migration 005) so every serverless
 * instance sees the same counter. Falls back to a per-instance in-memory
 * counter only if the database call fails.
 */
export async function rateLimit(key: string): Promise<boolean> {
  try {
    const { data, error } = await getServiceClient().rpc("hit_rate_limit", {
      p_key: key,
      p_max: MAX_PER_WINDOW,
      p_window_seconds: WINDOW_SECONDS,
    });
    if (!error && typeof data === "boolean") return data;
    console.error("rate limiter fallback:", error?.message);
  } catch (err) {
    console.error("rate limiter fallback:", err instanceof Error ? err.message : err);
  }
  return memoryLimit(key);
}

const attempts = new Map<string, { count: number; resetAt: number }>();
const MAX_FALLBACK_KEYS = 1_000;
let nextSweepAt = 0;

function memoryLimit(key: string, now = Date.now()): boolean {
  const entry = attempts.get(key);
  if (!entry && attempts.size >= MAX_FALLBACK_KEYS) {
    if (now >= nextSweepAt) {
      for (const [expiredKey, attempt] of attempts) {
        if (attempt.resetAt <= now) attempts.delete(expiredKey);
      }
      nextSweepAt = now + WINDOW_SECONDS * 1000;
    }
    if (attempts.size >= MAX_FALLBACK_KEYS) return false;
  }
  if (!entry || entry.resetAt <= now) {
    attempts.set(key, { count: 1, resetAt: now + WINDOW_SECONDS * 1000 });
    return true;
  }
  entry.count += 1;
  return entry.count <= MAX_PER_WINDOW;
}
