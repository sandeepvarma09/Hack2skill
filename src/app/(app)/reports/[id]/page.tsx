import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ArrowLeft, CalendarClock, MapPin, Tag } from "lucide-react";
import { CATEGORY_LABELS } from "@/types";
import { getItem } from "@/lib/db/items";
import { safeLoad } from "@/lib/db/safe-load";
import { uuidSchema } from "@/lib/api";
import { Card } from "@/components/ui/card";
import { StatusBadge, TypeBadge } from "@/components/ui/badge";
import { LoadError } from "@/components/ui/load-error";
import { ItemThumb } from "@/components/reports/item-thumb";
import { AnalysisCard } from "@/components/reports/analysis-card";
import { formatDateTime } from "@/lib/utils";
import { listRunsForItem } from "@/lib/db/agent-runs";
import { AgentActivityCard } from "@/components/agents/agent-activity";
import { Badge } from "@/components/ui/badge";

export default async function ReportDetailsPage({ params }: PageProps<"/reports/[id]">) {
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();
  await connection();
  const result = await safeLoad(() => getItem(id));
  if (!result.ok) return <LoadError {...result} />;
  const report = result.data;
  if (!report) notFound();
  const runs = await safeLoad(() => listRunsForItem(report.id));

  return (
    <>
      <Link href="/dashboard" className="mb-4 inline-flex items-center gap-1 text-sm text-ink-500 hover:text-ink-900">
        <ArrowLeft className="size-4" /> Dashboard
      </Link>

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-semibold tracking-tight text-ink-950">{report.itemName}</h1>
        <TypeBadge type={report.type} />
        <StatusBadge status={report.status} />
        {report.isDemo && <Badge tone="amber">DEMO</Badge>}
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="overflow-hidden lg:col-span-2">
          <ItemThumb report={report} className="aspect-[4/3] w-full rounded-none" />
          <div className="p-5">
            <p className="text-sm text-ink-700">{report.description}</p>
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
                <dd>
                  {report.type === "lost" ? "Lost" : "Found"} {formatDateTime(report.occurredAt)}
                </dd>
              </div>
            </dl>
            <p className="mt-4 text-xs text-ink-500">Reported {formatDateTime(report.createdAt)}</p>
          </div>
        </Card>

        <div className="lg:col-span-3">
          <AnalysisCard reportId={report.id} analysis={report.aiAnalysis ?? null} />
          <div className="mt-6">
            <AgentActivityCard runs={runs.ok ? runs.data : null} error={runs.ok ? null : runs.message} />
          </div>
        </div>
      </div>
    </>
  );
}
