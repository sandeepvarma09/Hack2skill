import { z } from "zod";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, checkPasscode, rateLimit } from "@/lib/auth/admin";
import { getAdminPasscode } from "@/lib/env";
import { clientKey, jsonError } from "@/lib/api";

const bodySchema = z.object({ passcode: z.string().min(1).max(200) });

export async function POST(request: Request) {
  if (!getAdminPasscode()) return jsonError(503, "ADMIN_PASSCODE is not set (min 8 characters) in .env.local");
  if (!(await rateLimit(`admin:${clientKey(request)}`))) return jsonError(429, "Too many attempts. Wait a minute.");
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError(400, "Passcode required");
  const token = checkPasscode(body.data.passcode);
  if (!token) return jsonError(401, "Wrong passcode");
  (await cookies()).set(ADMIN_COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 8,
  });
  return Response.json({ ok: true });
}

export async function DELETE() {
  (await cookies()).delete(ADMIN_COOKIE);
  return Response.json({ ok: true });
}
