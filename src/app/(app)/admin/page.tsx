import type { Metadata } from "next";
import { connection } from "next/server";
import { Activity, Clock, Inbox, ListChecks, PackageSearch } from "lucide-react";
import { CATEGORY_LABELS, matchDisplayStatus } from "@/types";
import { listItems } from "@/lib/db/items";
import { listMatchViews } from "@/lib/db/matches";
import { safeLoad } from "@/lib/db/safe-load";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { StatusBadge, TypeBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { LoadError } from "@/components/ui/load-error";
import { StatusSelect } from "@/components/reports/status-select";
import { formatDateTime } from "@/lib/utils";
import { isAdmin } from "@/lib/auth/admin";
import { getAdminPasscode } from "@/lib/env";
import { listRecentEvents } from "@/lib/db/workflow";
import { AdminLogin, AdminLogout, MatchActions } from "@/components/admin/admin-controls";
import Link from "next/link";
import { listRecentRuns } from "@/lib/db/agent-runs";
import { AgentActivityCard } from "@/components/agents/agent-activity";

export const metadata: Metadata = { title: "Admin · Lost & Found AI Detective" };

export default async function AdminPage() {
  await connection();
  if (!(await isAdmin())) {
    return (
      <>
        <PageHeader title="Admin dashboard" description="Staff area for verification review and recoveries." />
        <AdminLogin configured={getAdminPasscode() !== null} />
      </>
    );
  }
  const result = await safeLoad(() =>
    Promise.all([listItems({ limit: 100 }), listMatchViews(100), listRecentEvents(20)]),
  );

  const header = (
    <PageHeader
      title="Admin dashboard"
      description="Review verifications, manage report status and track recoveries."
      actions={<AdminLogout />}
    />
  );
  if (!result.ok) {
    return (
      <>
        {header}
        <LoadError {...result} />
      </>
    );
  }

  const [items, matches, events] = result.data;
  const runs = await safeLoad(() => listRecentRuns(40));
  const ACTIVE = ["potential_match", "verification_pending", "manual_review", "verification_passed", "recovery_in_progress"];
  // Manual review first, then by score.
  const reviewQueue = matches
    .filter((v) => ACTIVE.includes(v.match.workflowStatus))
    .sort((a, b) => Number(b.match.workflowStatus === "manual_review") - Number(a.match.workflowStatus === "manual_review") || b.match.score - a.match.score);
  const recovered = items.filter((i) => i.status === "recovered").length;
  const recoveryRate = items.length ? Math.round((recovered / items.length) * 100) : 0;

  return (
    <>
      {header}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total reports" value={items.length} icon={ListChecks} iconClassName="bg-ink-100 text-ink-700" />
        <StatCard label="Open reports" value={items.filter((i) => i.status === "open").length} icon={PackageSearch} iconClassName="bg-sky-50 text-sky-600" />
        <StatCard label="In verification" value={items.filter((i) => i.status === "verifying").length} icon={Clock} iconClassName="bg-amber-50 text-amber-600" />
        <StatCard label="Recovery rate" value={`${recoveryRate}%`} icon={Activity} iconClassName="bg-emerald-50 text-emerald-600" />
      </div>

      <Card className="mt-6 overflow-hidden">
        <CardHeader title="All reports" description="Change a status to move a case forward" />
        {items.length === 0 ? (
          <EmptyState icon={Inbox} title="No reports yet" description="Submitted lost and found reports will appear here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-ink-50 text-xs uppercase tracking-wide text-ink-500">
                <tr>
                  <th className="px-5 py-2.5 font-medium">Item</th>
                  <th className="px-5 py-2.5 font-medium">Type</th>
                  <th className="px-5 py-2.5 font-medium">Category</th>
                  <th className="px-5 py-2.5 font-medium">Location</th>
                  <th className="px-5 py-2.5 font-medium">Date</th>
                  <th className="px-5 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {items.map((r) => (
                  <tr key={r.id} className="hover:bg-ink-50/60">
                    <td className="px-5 py-3 font-medium text-ink-900">{r.itemName}</td>
                    <td className="px-5 py-3"><TypeBadge type={r.type} /></td>
                    <td className="px-5 py-3 text-ink-600">{CATEGORY_LABELS[r.category]}</td>
                    <td className="max-w-[220px] truncate px-5 py-3 text-ink-600">{r.location}</td>
                    <td className="whitespace-nowrap px-5 py-3 text-ink-600">{formatDateTime(r.occurredAt)}</td>
                    <td className="px-5 py-3"><StatusSelect key={r.status} id={r.id} status={r.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="mt-6">
        <CardHeader
          title="Verification & recovery queue"
          description="Approve or reject claims, send questions, and mark items as returned"
        />
        {reviewQueue.length === 0 && (
          <EmptyState icon={Clock} title="Nothing to review" description="Possible matches awaiting a staff decision appear here." />
        )}
        <ul className="divide-y divide-ink-100">
          {reviewQueue.map(({ match, lost, found }) => (
            <li key={match.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <Link href={`/matches/${match.id}`} className="block truncate text-sm font-medium text-ink-900 hover:text-brand-700">
                  {lost.itemName} <span className="text-ink-500">↔</span> {found.itemName}
                </Link>
                <p className="text-xs text-ink-500">Score {match.score}/100 · {match.confidenceLabel} confidence</p>
              </div>
              <StatusBadge status={matchDisplayStatus(match)} />
              <MatchActions matchId={match.id} status={match.workflowStatus} />
            </li>
          ))}
        </ul>
      </Card>

      <Card className="mt-6">
        <CardHeader title="Recovery activity" description="Every workflow step, newest first" />
        {events.length === 0 ? (
          <EmptyState icon={Activity} title="No activity yet" description="Agent and staff actions are logged here." />
        ) : (
          <ol className="divide-y divide-ink-100 text-sm">
            {events.map((ev) => (
              <li key={ev.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3">
                <span className="w-28 shrink-0 text-xs text-ink-500">{formatDateTime(ev.createdAt)}</span>
                <span className="rounded bg-ink-100 px-1.5 py-0.5 text-[11px] font-medium text-ink-600">{ev.actor}</span>
                <Link href={`/matches/${ev.matchId}`} className="text-ink-800 hover:text-brand-700">
                  {typeof ev.detail.to === "string"
                    ? `${String(ev.detail.from).replace(/_/g, " ")} → ${ev.detail.to.replace(/_/g, " ")}`
                    : ev.eventType.replace(/_/g, " ")}
                </Link>
                {typeof ev.detail.note === "string" && <span className="text-xs text-ink-500">{ev.detail.note}</span>}
              </li>
            ))}
          </ol>
        )}
      </Card>
      <div id="agents" className="mt-6">
        <AgentActivityCard
          runs={runs.ok ? runs.data : null}
          error={runs.ok ? null : runs.message}
          description="Latest 40 real agent invocations across all workflows"
        />
      </div>
    </>
  );
}
