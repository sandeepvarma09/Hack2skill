import { NextResponse } from "next/server";
import { createAuthClient } from "@/lib/auth/session";

export async function POST(request: Request) {
  const supabase = await createAuthClient();
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL("/", request.url), { status: 303 });
}
