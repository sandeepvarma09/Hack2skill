"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, LogOut, ShieldCheck } from "lucide-react";
import type { MatchStatus } from "@/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

async function post(url: string, body?: unknown): Promise<string | null> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.ok) return null;
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  return data?.error ?? `Request failed (${res.status})`;
}

export function AdminLogin({ configured }: { configured: boolean }) {
  const router = useRouter();
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const err = await post("/api/admin/session", { passcode });
    setPending(false);
    if (err) setError(err);
    else router.refresh();
  }

  return (
    <Card className="mx-auto max-w-sm p-6">
      <ShieldCheck className="size-8 text-brand-600" />
      <h2 className="mt-3 text-lg font-semibold text-ink-950">Admin login</h2>
      <p className="mt-1 text-sm text-ink-500">Staff only. Uses the ADMIN_PASSCODE set on the server.</p>
      {!configured && (
        <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
          ADMIN_PASSCODE is not set (min 8 characters) in .env.local. Add it and restart the server.
        </p>
      )}
      <form onSubmit={submit} className="mt-4 space-y-3">
        <input
          type="password"
          value={passcode}
          onChange={(e) => setPasscode(e.target.value)}
          placeholder="Passcode"
          autoComplete="current-password"
          className="block w-full rounded-lg px-3 py-2 text-sm ring-1 ring-inset ring-ink-200 focus:outline-none focus:ring-2 focus:ring-brand-500"
        />
        <Button type="submit" className="w-full" disabled={pending || !passcode || !configured}>
          {pending && <Loader2 className="size-4 animate-spin" />} Log in
        </Button>
        {error && <p className="text-xs text-rose-600">{error}</p>}
      </form>
    </Card>
  );
}

export function AdminLogout() {
  const router = useRouter();
  return (
    <Button
      variant="secondary"
      size="sm"
      onClick={async () => {
        await fetch("/api/admin/session", { method: "DELETE" });
        router.refresh();
      }}
    >
      <LogOut className="size-4" /> Log out
    </Button>
  );
}

/** Per-match admin actions; available actions depend on the workflow status. */
export function MatchActions({ matchId, status }: { matchId: string; status: MatchStatus }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  async function run(label: string, url: string, body?: unknown) {
    setBusy(label);
    setError(null);
    const err = await post(url, body);
    setBusy(null);
    if (err) setError(err);
    startTransition(() => router.refresh());
  }

  const base = `/api/admin/matches/${matchId}`;
  const buttons: { label: string; variant: "primary" | "secondary" | "danger"; action: () => void }[] = [];
  if (status === "potential_match" || status === "manual_review") {
    buttons.push({ label: "Send questions", variant: "secondary", action: () => run("Send questions", `/api/matches/${matchId}/verification/generate`) });
  }
  if (status === "manual_review" || status === "verification_pending") {
    buttons.push({ label: "Approve", variant: "primary", action: () => run("Approve", `${base}/review`, { decision: "approve", note: "Approved after staff review" }) });
  }
  if (status !== "recovered" && status !== "rejected") {
    buttons.push({ label: "Reject", variant: "danger", action: () => run("Reject", `${base}/review`, { decision: "reject", note: "Rejected by staff" }) });
  }
  if (status === "verification_passed" || status === "recovery_in_progress") {
    buttons.push({ label: "Mark as returned", variant: "primary", action: () => run("Mark as returned", `${base}/recovered`, { note: "Handed over at the lost & found desk" }) });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap justify-end gap-2">
        {buttons.map((b) => (
          <Button key={b.label} size="sm" variant={b.variant} disabled={busy !== null} onClick={b.action}>
            {busy === b.label && <Loader2 className="size-3.5 animate-spin" />}
            {b.label}
          </Button>
        ))}
      </div>
      {error && <p className="text-xs text-rose-600">{error}</p>}
    </div>
  );
}
