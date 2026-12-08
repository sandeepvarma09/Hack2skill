import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ArrowLeft, CalendarClock, Check, Info, MapPin, ShieldAlert, Sparkles, Tag } from "lucide-react";
import { CATEGORY_LABELS, matchDisplayStatus, type MatchStatus, type Report } from "@/types";
import { getMatchView } from "@/lib/db/matches";
import { safeLoad } from "@/lib/db/safe-load";
import { uuidSchema } from "@/lib/api";
import { SIGNAL_LABELS, WEIGHTS, type SignalKey } from "@/lib/matching/scoring";
import { Card, CardHeader } from "@/components/ui/card";
import { StatusBadge, TypeBadge } from "@/components/ui/badge";
import { LoadError } from "@/components/ui/load-error";
import { ItemThumb } from "@/components/reports/item-thumb";
import { ScoreBar, scoreTone } from "@/components/matches/score-bar";
import { VerificationPanel } from "@/components/matches/verification-panel";
import { cn, formatDateTime } from "@/lib/utils";
import { isAdmin } from "@/lib/auth/admin";
import { listRunsForMatch } from "@/lib/db/agent-runs";
import { AgentActivityCard } from "@/components/agents/agent-activity";

const STEPS: { label: string; reached: MatchStatus[] }[] = [
  { label: "Possible match", reached: ["potential_match", "verification_pending", "verification_passed", "manual_review", "recovery_in_progress", "recovered"] },
  { label: "Verification pending", reached: ["verification_pending", "verification_passed", "manual_review", "recovery_in_progress", "recovered"] },
  { label: "Verification passed or staff review", reached: ["verification_passed", "manual_review", "recovery_in_progress", "recovered"] },
  { label: "Recovery in progress", reached: ["recovery_in_progress", "recovered"] },
  { label: "Item returned", reached: ["recovered"] },
];

function ReportPanel({ report }: { report: Report }) {
  return (
    <Card className="overflow-hidden">
      <ItemThumb report={report} className="h-40 w-full rounded-none" />
      <div className="p-5">
        <div className="flex items-center justify-between gap-2">
          <TypeBadge type={report.type} />
          <StatusBadge status={report.status} />
        </div>
        <Link href={`/reports/${report.id}`} className="mt-3 block font-semibold text-ink-950 hover:text-brand-700">
          {report.itemName}
        </Link>
        <p className="mt-1 text-sm text-ink-600">{report.description}</p>
        <dl className="mt-4 space-y-2 text-sm text-ink-600">
          <div className="flex items-center gap-2">
            <Tag className="size-4 text-ink-500" />
            <dd>
              {CATEGORY_LABELS[report.category]} · {report.colour}
              {report.brand ? ` · ${report.brand}` : ""}
            </dd>
          </div>
          <div className="flex items-center gap-2">
            <MapPin className="size-4 text-ink-500" />
            <dd>{report.location}</dd>
          </div>
          <div className="flex items-center gap-2">
            <CalendarClock className="size-4 text-ink-500" />
            <dd>{formatDateTime(report.occurredAt)}</dd>
          </div>
        </dl>
      </div>
    </Card>
  );
}

export default async function MatchDetailsPage({ params }: PageProps<"/matches/[id]">) {
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();
  await connection();
  const result = await safeLoad(() => getMatchView(id));
  if (!result.ok) return <LoadError {...result} />;
  if (!result.data) notFound();
  const { match, lost, found } = result.data;
  const admin = await isAdmin();
  const runs = admin ? await safeLoad(() => listRunsForMatch(match.id)) : null;
  const tone = scoreTone(match.score);
  const status = matchDisplayStatus(match);

  return (
    <>
      <Link href="/matches" className="mb-4 inline-flex items-center gap-1 text-sm text-ink-500 hover:text-ink-900">
        <ArrowLeft className="size-4" /> All matches
      </Link>

      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-ink-950">Possible match</h1>
            <StatusBadge status={status} />
          </div>
          <p className="mt-1 text-sm text-ink-500">Found by the Detective Agent {formatDateTime(match.createdAt)}</p>
        </div>
        <div className="rounded-xl bg-white px-5 py-3 text-right ring-1 ring-ink-200">
          <p className={cn("text-3xl font-semibold tabular-nums", tone.text)}>{match.score}/100</p>
          <p className="text-xs text-ink-500">
            {match.confidenceLabel} confidence · {Math.round(match.coverage * 100)}% of signals available
          </p>
        </div>
      </div>

      <p className="mb-6 flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
        <ShieldAlert className="mt-0.5 size-4 shrink-0" />
        {match.workflowStatus === "recovered"
          ? "Returned to the owner after verification and staff handover."
          : "Ownership is not confirmed until verification passes and staff complete the handover."}
      </p>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="grid gap-6 sm:grid-cols-2 lg:col-span-2">
          <ReportPanel report={lost} />
          <ReportPanel report={found} />

          <Card className="sm:col-span-2">
            <CardHeader title="Why the Detective Agent suggested this" description="Deterministic weighted score" />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              {(Object.keys(WEIGHTS) as SignalKey[]).map((k) => {
                const s = match.breakdown[k];
                const label = `${SIGNAL_LABELS[k]} · ${WEIGHTS[k]}%`;
                return s?.available && s.score !== null ? (
                  <div key={k}>
                    <ScoreBar score={Math.round(s.score * 100)} label={label} />
                    <p className="mt-1 text-[11px] text-ink-500">{s.detail}</p>
                  </div>
                ) : (
                  <div key={k}>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="text-ink-600">{label}</span>
                      <span className="text-ink-500">Not enough information</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[repeating-linear-gradient(45deg,var(--color-ink-100),var(--color-ink-100)_4px,var(--color-ink-200)_4px,var(--color-ink-200)_8px)]" />
                  </div>
                );
              })}
            </div>
            <div className="border-t border-ink-100 px-5 py-4">
              <ul className="space-y-1.5 text-sm text-ink-700">
                {match.reasons.map((r) => (
                  <li key={r} className="flex gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-brand-600" /> {r}
                  </li>
                ))}
              </ul>
            </div>
            <div className="border-t border-ink-100 bg-ink-50/60 px-5 py-4 text-sm text-ink-700">
              <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-ink-500">
                {match.explanationSource === "ai" ? (
                  <>
                    <Sparkles className="size-3.5 text-brand-600" /> Explanation written by Google Gemini (the score itself is deterministic, not AI-generated)
                  </>
                ) : (
                  <>
                    <Info className="size-3.5" /> Explanation generated without AI
                  </>
                )}
              </p>
              {match.explanation}
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <VerificationPanel matchId={match.id} />

          <Card>
            <CardHeader title="Recovery progress" description={match.workflowStatus === "manual_review" ? "Waiting for staff review" : undefined} />
            <ol className="space-y-4 p-5">
              {STEPS.map((step) => {
                const done = step.reached.includes(status);
                return (
                  <li key={step.label} className="flex items-center gap-3 text-sm">
                    <span
                      className={cn(
                        "grid size-6 place-items-center rounded-full ring-1",
                        done ? "bg-brand-500 text-white ring-brand-500" : "bg-white text-ink-300 ring-ink-200",
                      )}
                    >
                      <Check className="size-3.5" />
                    </span>
                    <span className={done ? "font-medium text-ink-900" : "text-ink-500"}>{step.label}</span>
                  </li>
                );
              })}
            </ol>
            {status === "rejected" && (
              <p className="border-t border-ink-100 px-5 py-3 text-xs text-rose-600">This match was rejected.</p>
            )}
          </Card>
        </div>
      </div>

      <div className="mt-6">
        {runs ? (
          <AgentActivityCard runs={runs.ok ? runs.data : null} error={runs.ok ? null : runs.message} />
        ) : (
          <p className="rounded-xl bg-white p-4 text-sm text-ink-500 ring-1 ring-ink-200/70">
            Agent activity for this match is visible to staff (log in at /admin) and to the owner after unlocking
            verification with the claim code.
          </p>
        )}
      </div>
    </>
  );
}
