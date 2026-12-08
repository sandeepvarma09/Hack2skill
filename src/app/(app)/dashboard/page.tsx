import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { CheckCircle2, Inbox, PackagePlus, PackageSearch, Sparkles } from "lucide-react";
import { matchDisplayStatus, type Report } from "@/types";
import { listItems } from "@/lib/db/items";
import { listMatchViews } from "@/lib/db/matches";
import { safeLoad } from "@/lib/db/safe-load";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { LoadError } from "@/components/ui/load-error";
import { ButtonLink } from "@/components/ui/button";
import { ReportRow } from "@/components/reports/report-row";
import { ReportsChart, type DailyReports } from "@/components/dashboard/reports-chart";
import { scoreTone } from "@/components/matches/score-bar";
import { formatDateTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Dashboard · Lost & Found AI Detective" };

const dayLabel = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" });

function lastSevenDays(reports: Report[]): DailyReports[] {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    return { day: dayLabel.format(d), lost: 0, found: 0 };
  });
  for (const r of reports) {
    const bucket = days.find((d) => d.day === dayLabel.format(new Date(r.createdAt)));
    if (bucket) bucket[r.type] += 1;
  }
  return days;
}

export default async function DashboardPage() {
  await connection();
  const result = await safeLoad(() => Promise.all([listItems({ limit: 100 }), listMatchViews(100)]));

  const header = (
    <PageHeader
      title="Campus overview"
      description="Live status of lost and found reports and AI match activity."
      actions={
        <>
          <ButtonLink href="/report/found" variant="secondary">
            <PackagePlus className="size-4" /> Found something
          </ButtonLink>
          <ButtonLink href="/report/lost">
            <PackageSearch className="size-4" /> Report lost
          </ButtonLink>
        </>
      }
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

  const [reports, matches] = result.data;
  const count = (fn: (r: Report) => boolean) => reports.filter(fn).length;
  const recentReports = reports.slice(0, 6);
  const recentMatches = [...matches]
    .sort((a, b) => b.match.createdAt.localeCompare(a.match.createdAt))
    .slice(0, 5);
  const potential = matches.filter((v) => ["potential_match", "verification_pending", "manual_review"].includes(matchDisplayStatus(v.match))).length;

  return (
    <>
      {header}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Lost reports" value={count((r) => r.type === "lost")} hint="All time" icon={PackageSearch} iconClassName="bg-rose-50 text-rose-600" />
        <StatCard label="Found reports" value={count((r) => r.type === "found")} hint="All time" icon={PackagePlus} iconClassName="bg-brand-50 text-brand-600" />
        <StatCard label="Potential matches" value={potential} hint="Awaiting verification" icon={Sparkles} iconClassName="bg-violet-50 text-violet-600" />
        <StatCard label="Recovered" value={count((r) => r.status === "recovered")} hint="Returned to owners" icon={CheckCircle2} iconClassName="bg-emerald-50 text-emerald-600" />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Reports this week" description="New lost vs found reports per day" />
          <div className="p-4">
            <ReportsChart data={lastSevenDays(reports)} />
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Recent match activity"
            action={
              <Link href="/matches" className="text-xs font-medium text-brand-700 hover:text-brand-800">
                View all
              </Link>
            }
          />
          {recentMatches.length === 0 && (
            <EmptyState icon={Sparkles} title="No matches yet" description="The Detective Agent lists possible matches here." />
          )}
          <ul className="divide-y divide-ink-100">
            {recentMatches.map(({ match, lost }) => (
              <li key={match.id}>
                <Link href={`/matches/${match.id}`} className="flex items-center gap-3 px-5 py-3.5 hover:bg-ink-50">
                  <span className={`w-11 text-sm font-semibold tabular-nums ${scoreTone(match.score).text}`}>
                    {match.score}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink-900">{lost.itemName}</p>
                    <p className="text-xs text-ink-500">{formatDateTime(match.createdAt)}</p>
                  </div>
                  <StatusBadge status={matchDisplayStatus(match)} />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader title="Recent reports" description="Newest lost and found submissions" />
        {recentReports.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title="No reports yet"
            description="Reports submitted by students and staff will appear here."
            action={<ButtonLink href="/report/lost">Create the first report</ButtonLink>}
          />
        ) : (
          <ul className="divide-y divide-ink-100">
            {recentReports.map((r) => (
              <ReportRow key={r.id} report={r} />
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
