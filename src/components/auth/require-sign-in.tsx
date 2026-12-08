import type { ReactNode } from "react";
import { LogIn } from "lucide-react";
import { getSessionUser } from "@/lib/auth/session";
import { isAdmin } from "@/lib/auth/admin";
import { Card } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";

/** Renders children for a signed-in user (or staff); otherwise a sign-in prompt. */
export async function RequireSignIn({ next, children }: { next: string; children: ReactNode }) {
  const [user, admin] = await Promise.all([getSessionUser(), isAdmin()]);
  if (user || admin) return <>{children}</>;
  return (
    <Card className="mx-auto max-w-md p-8 text-center">
      <LogIn className="mx-auto size-10 text-brand-600" />
      <h2 className="mt-4 text-lg font-semibold text-ink-950">Sign in to submit a report</h2>
      <p className="mt-2 text-sm text-ink-600">
        Reports are linked to your Google account so you can follow your case and see matches on your profile.
      </p>
      <ButtonLink href={`/login?next=${encodeURIComponent(next)}`} className="mt-6">
        Continue with Google
      </ButtonLink>
    </Card>
  );
}
