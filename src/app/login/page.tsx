import type { Metadata } from "next";
import { Suspense } from "react";
import { Logo } from "@/components/layout/logo";
import { GoogleSignIn } from "@/components/auth/google-sign-in";

export const metadata: Metadata = { title: "Sign in · Lost & Found AI Detective" };

export default function LoginPage() {
  return (
    <main id="main" className="flex flex-1 items-center justify-center bg-ink-50 px-4 py-16">
      <div className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-sm ring-1 ring-ink-200/70">
        <Logo />
        <h1 className="mt-6 text-xl font-semibold tracking-tight text-ink-950">Sign in</h1>
        <p className="mt-1 text-sm text-ink-600">
          Use your Google account to report items and follow your cases. We only read your name, email and photo.
        </p>
        <Suspense>
          <GoogleSignIn />
        </Suspense>
      </div>
    </main>
  );
}
