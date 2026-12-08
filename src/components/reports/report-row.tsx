import Link from "next/link";
import { MapPin } from "lucide-react";
import type { Report } from "@/types";
import { CATEGORY_LABELS } from "@/types";
import { Badge, StatusBadge, TypeBadge } from "@/components/ui/badge";
import { ItemThumb } from "./item-thumb";
import { formatDateTime } from "@/lib/utils";

export function ReportRow({ report }: { report: Report }) {
  return (
    <li className="relative flex items-center gap-4 px-5 py-3.5 hover:bg-ink-50">
      <ItemThumb report={report} className="size-11" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <Link href={`/reports/${report.id}`} className="truncate text-sm font-medium text-ink-900 after:absolute after:inset-0">
            {report.itemName}
          </Link>
          <TypeBadge type={report.type} />
          {report.isDemo && <Badge tone="amber">DEMO</Badge>}
        </div>
        <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-ink-500">
          <MapPin className="size-3 shrink-0" />
          <span className="truncate">{report.location}</span>
          <span className="hidden sm:inline">· {CATEGORY_LABELS[report.category]}</span>
        </p>
      </div>
      <div className="hidden shrink-0 text-right sm:block">
        <StatusBadge status={report.status} />
        <p className="mt-1 text-xs text-ink-500">{formatDateTime(report.occurredAt)}</p>
      </div>
    </li>
  );
}
