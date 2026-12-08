"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, KeyRound, Loader2, Lock, ShieldQuestion } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/utils";
import type { AgentRun } from "@/types";
import { AgentActivityList } from "@/components/agents/agent-activity";

interface Question {
  id: string;
  question: string;
  generatedBy: "ai" | "template";
}

interface VerificationState {
  status: string;
  questions: Question[];
  attemptsRemaining: number;
  lockedUntil: string | null;
}

interface ActivityEvent {
  id: string;
  eventType: string;
  actor: string;
  detail: { from?: string; to?: string; note?: string | null };
  createdAt: string;
}

const inputClass =
  "block w-full rounded-lg bg-white px-3 py-2 text-sm text-ink-900 ring-1 ring-inset ring-ink-200 placeholder:text-ink-500 focus:outline-none focus:ring-2 focus:ring-brand-500";

const pretty = (s?: string) => (s ?? "").replace(/_/g, " ");

/**
 * Claimant panel: unlocks with the claim code, shows question TEXT only and
 * posts answers to the server. Expected answers never reach the browser.
 */
export function VerificationPanel({ matchId }: { matchId: string }) {
  const router = useRouter();
  const [claimCode, setClaimCode] = useState("");
  const [state, setState] = useState<VerificationState | null>(null);
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [runs, setRuns] = useState<AgentRun[] | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ result: string; message: string } | null>(null);
  // Computed when data loads (not during render) to keep rendering pure.
  const [locked, setLocked] = useState(false);
  const unlockedContent = useRef<HTMLElement>(null);
  const unlocked = state !== null;

  useEffect(() => {
    if (unlocked) unlockedContent.current?.focus();
  }, [unlocked]);

  function registerUnlockedContent(node: HTMLElement | null) {
    unlockedContent.current = node;
  }

  async function refreshVerification(code: string) {
    const headers = { "x-claim-code": code };
    const matchUrl = `/api/matches/${matchId}`;
    const [verification, activity, agentActivity] = await Promise.allSettled([
      fetch(`${matchUrl}/verification`, { headers }),
      fetch(`${matchUrl}/activity`, { headers }).then(async (response) =>
        response.ok ? ((await response.json()) as { events: ActivityEvent[] }).events : [],
      ),
      fetch(`${matchUrl}/agent-activity`, { headers }).then(async (response) =>
        response.ok ? ((await response.json()) as { runs: AgentRun[] }).runs : null,
      ),
    ]);
    if (verification.status === "rejected") throw verification.reason;
    const response = verification.value;
    const body = await response.json().catch(() => null);
    if (!response.ok || !body || !Array.isArray(body.questions)) {
      return body?.error ?? `Could not load verification (${response.status}).`;
    }
    const next = body as VerificationState;
    setState(next);
    setLocked(Boolean(next.lockedUntil && Date.parse(next.lockedUntil) > Date.now()));
    setEvents(activity.status === "fulfilled" ? activity.value ?? [] : []);
    setRuns(agentActivity.status === "fulfilled" ? agentActivity.value ?? null : null);
    return null;
  }

  async function unlock(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (loading || claimCode.trim().length < 6) return;
    setLoading(true);
    setError(null);
    try {
      setError(await refreshVerification(claimCode.trim()));
    } catch {
      setError("Could not load verification. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!state || loading || locked) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch(`/api/matches/${matchId}/verification/answers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          claimCode: claimCode.trim(),
          answers: state.questions.map((q) => ({ questionId: q.id, answer: answers[q.id] ?? "" })),
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body) {
        setError(body?.error ?? `Request failed (${res.status})`);
        // A conflict can mean the attempt state changed on the server.
        if (res.status === 409) await refreshVerification(claimCode.trim()).catch(() => null);
        return;
      }
      setResult({ result: body.result, message: body.message });
      setAnswers({});
      router.refresh();
      try {
        setError(await refreshVerification(claimCode.trim()));
      } catch {
        setError("Your answers were submitted, but verification status could not be refreshed.");
      }
    } catch {
      setError("Network error. Try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card>
      <CardHeader title="Ownership verification" description="For the person who reported this item as lost" />
      <div className="space-y-4 p-5">
        {!state ? (
          <form
            onSubmit={unlock}
            aria-busy={loading}
            className="space-y-3"
          >
            <label htmlFor="claimCode" className="flex items-center gap-2 text-sm font-medium text-ink-800">
              <KeyRound className="size-4 text-brand-600" /> Your claim code
            </label>
            <input
              id="claimCode"
              value={claimCode}
              onChange={(e) => setClaimCode(e.target.value)}
              placeholder="LF-XXXX-XXXX"
              autoComplete="off"
              aria-describedby="claim-code-help"
              readOnly={loading}
              className={`${inputClass} font-mono uppercase`}
            />
            <Button type="submit" className="w-full" disabled={loading || claimCode.trim().length < 6}>
              {loading && <Loader2 className="size-4 animate-spin" />} Unlock verification
            </Button>
            <p id="claim-code-help" className="text-xs text-ink-500">
              Use the private claim code shown when you submitted the lost report. It unlocks ownership verification for this match.
            </p>
          </form>
        ) : state.status === "verification_pending" && state.questions.length > 0 ? (
          <form ref={registerUnlockedContent} tabIndex={-1} aria-label="Ownership questions" onSubmit={submit} aria-busy={loading} className="space-y-4">
            {state.questions.map((q, i) => (
              <div key={q.id}>
                <label htmlFor={`a-${q.id}`} className="mb-1.5 flex items-start gap-2 text-sm font-medium text-ink-800">
                  <ShieldQuestion className="mt-0.5 size-4 shrink-0 text-brand-600" />
                  {i + 1}. {q.question}
                </label>
                <input
                  id={`a-${q.id}`}
                  value={answers[q.id] ?? ""}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                  maxLength={300}
                  disabled={locked}
                  readOnly={loading}
                  aria-describedby="verification-attempts"
                  className={inputClass}
                />
              </div>
            ))}
            <p id="verification-attempts" className="text-xs text-ink-500">
              {state.questions[0]?.generatedBy === "ai"
                ? "Questions written by Google Gemini from the owner's private details. "
                : "Standard question (generated without AI). "}
              {state.attemptsRemaining} attempt(s) remaining.
              {locked && ` Locked until ${formatDateTime(state.lockedUntil!)} after a wrong attempt.`}
            </p>
            <Button type="submit" className="w-full" disabled={loading || Boolean(locked)}>
              {loading && <Loader2 className="size-4 animate-spin" />} Submit answers
            </Button>
          </form>
        ) : (
          <p ref={registerUnlockedContent} tabIndex={-1} className="rounded-lg bg-ink-50 p-3 text-sm text-ink-700">
            Current status: <strong>{pretty(state.status)}</strong>. No questions to answer right now.
          </p>
        )}

        {result && (
          <p
            role="status"
            className={`flex items-start gap-2 rounded-lg p-3 text-sm ${
              result.result === "passed" ? "bg-brand-50 text-brand-800" : result.result === "uncertain" ? "bg-amber-50 text-amber-900" : "bg-rose-50 text-rose-700"
            }`}
          >
            {result.result === "passed" ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0" />}
            {result.message}
          </p>
        )}
        {error && (
          <p role="alert" className="flex items-start gap-2 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {error}
          </p>
        )}

        <p className="flex items-start gap-1.5 text-xs text-ink-500">
          <Lock className="mt-0.5 size-3.5 shrink-0" />
          Questions come from private details only the owner gave. Answers are checked on the server; the expected
          answers are never sent to your browser.
        </p>

        {events.length > 0 && (
          <div className="border-t border-ink-100 pt-4">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-500">Activity</h3>
            <ol className="space-y-2 text-xs text-ink-600">
              {events.map((ev) => (
                <li key={ev.id}>
                  <span className="text-ink-500">{formatDateTime(ev.createdAt)}</span> · {ev.actor}:{" "}
                  {ev.detail.to ? `${pretty(ev.detail.from)} → ${pretty(ev.detail.to)}` : pretty(ev.eventType)}
                  {ev.detail.note ? ` (${ev.detail.note})` : ""}
                </li>
              ))}
            </ol>
          </div>
        )}
        {runs && (
          <div className="-mx-5 border-t border-ink-100">
            <h3 className="px-5 pt-4 text-xs font-semibold uppercase tracking-wide text-ink-500">Agent activity</h3>
            <AgentActivityList runs={runs} />
          </div>
        )}
      </div>
    </Card>
  );
}
