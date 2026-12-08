import { NextResponse } from "next/server";
import { createAuthClient } from "@/lib/auth/session";

/** OAuth redirect target: exchanges the code for a session cookie. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const nextParam = url.searchParams.get("next") ?? "/dashboard";
  const fallback = new URL("/dashboard", url.origin);
  const destination = nextParam.startsWith("/") && URL.canParse(nextParam, url.origin)
    ? new URL(nextParam, url.origin)
    : fallback;

  if (code) {
    const supabase = await createAuthClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(destination.origin === url.origin ? destination : fallback);
  }
  const reason = url.searchParams.get("error_description") ?? "Sign-in was cancelled or failed";
  return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(reason.slice(0, 120))}`, url.origin));
}
