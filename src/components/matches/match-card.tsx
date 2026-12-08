import Link from "next/link";
import { ArrowRight, ArrowLeftRight } from "lucide-react";
import { matchDisplayStatus, type MatchView, type Report } from "@/types";
import { Card } from "@/components/ui/card";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { ItemThumb } from "@/components/reports/item-thumb";
import { ScoreBar, scoreTone } from "./score-bar";

function Side({ report }: { report: Report }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <ItemThumb report={report} className="size-12" />
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-500">{report.type}</p>
        <p className="truncate text-sm font-medium text-ink-900">{report.itemName}</p>
        <p className="truncate text-xs text-ink-500">{report.location}</p>
      </div>
    </div>
  );
}

export function MatchCard({ match, lost, found }: MatchView) {
  const tone = scoreTone(match.score);
  return (
    <Card className="group p-5 transition hover:ring-brand-300">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          <StatusBadge status={matchDisplayStatus(match)} />
          {(lost.isDemo || found.isDemo) && <Badge tone="amber">DEMO</Badge>}
        </div>
        <div className="text-right">
          <p className={`text-2xl font-semibold tabular-nums ${tone.text}`}>{match.score}</p>
          <p className="text-[11px] text-ink-500">Possible match · {match.confidenceLabel} confidence</p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <Side report={lost} />
        <ArrowLeftRight className="size-4 text-ink-300" />
        <Side report={found} />
      </div>

      <ScoreBar score={match.score} className="mt-4" />
      <ul className="mt-3 space-y-1 text-sm text-ink-600">
        {match.reasons.slice(0, 2).map((r) => (
          <li key={r} className="line-clamp-1">
            · {r}
          </li>
        ))}
      </ul>

      <Link
        href={`/matches/${match.id}`}
        className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:text-brand-800"
      >
        View details <ArrowRight className="size-4 transition group-hover:translate-x-0.5" />
      </Link>
    </Card>
  );
}
