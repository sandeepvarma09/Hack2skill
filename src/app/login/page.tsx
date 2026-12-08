import type { Metadata } from "next";
import { Suspense } from "react";
import { Logo } from "@/components/layout/logo";
import { ButtonLink } from "@/components/ui/button";
import { GoogleSignIn } from "@/components/auth/google-sign-in";

export const metadata: Metadata = { title: "Sign in · Lost & Found AI Detective" };

export default function LoginPage() {
  return (
    <main id="main" className="flex flex-1 items-center justify-center bg-ink-50 px-4 py-16">
      <div className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-sm ring-1 ring-ink-200/70">
        <Logo />
        <h1 className="mt-6 text-xl font-semibold tracking-tight text-ink-950">Sign in</h1>
        <p className="mt-1 text-sm text-ink-600">
          Google sign-in is optional. Use it to keep new reports in your profile, or submit a report as a guest.
        </p>
        <Suspense>
          <GoogleSignIn />
        </Suspense>
        <div className="mt-4 flex flex-wrap gap-2">
          <ButtonLink href="/report/lost" variant="secondary">Report lost as guest</ButtonLink>
          <ButtonLink href="/report/found" variant="secondary">Report found as guest</ButtonLink>
        </div>
      </div>
    </main>
  );
}
