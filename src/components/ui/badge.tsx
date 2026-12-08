import type { ReactNode } from "react";
import type { MatchStatus, ReportStatus, ReportType } from "@/types";
import { cn } from "@/lib/utils";

export type Tone = "neutral" | "brand" | "amber" | "sky" | "violet" | "emerald" | "rose";

const tones: Record<Tone, string> = {
  neutral: "bg-ink-100 text-ink-700 ring-ink-200",
  brand: "bg-brand-50 text-brand-700 ring-brand-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  sky: "bg-sky-50 text-sky-700 ring-sky-200",
  violet: "bg-violet-50 text-violet-700 ring-violet-200",
  emerald: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  rose: "bg-rose-50 text-rose-700 ring-rose-200",
};

export function Badge({
  tone = "neutral",
  dot = false,
  className,
  children,
}: {
  tone?: Tone;
  dot?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap",
        tones[tone],
        className,
      )}
    >
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}

const statusMeta: Record<ReportStatus | MatchStatus, { label: string; tone: Tone }> = {
  open: { label: "Open", tone: "sky" },
  matched: { label: "Matched", tone: "violet" },
  verifying: { label: "Verifying", tone: "amber" },
  recovered: { label: "Recovered", tone: "emerald" },
  rejected: { label: "Rejected", tone: "rose" },
  potential_match: { label: "Possible match", tone: "violet" },
  verification_pending: { label: "Verification pending", tone: "amber" },
  verification_passed: { label: "Verification passed", tone: "brand" },
  manual_review: { label: "Manual review", tone: "amber" },
  recovery_in_progress: { label: "Recovery in progress", tone: "sky" },
  closed: { label: "Closed", tone: "neutral" },
};

export function StatusBadge({ status }: { status: ReportStatus | MatchStatus }) {
  const meta = statusMeta[status];
  return (
    <Badge tone={meta.tone} dot>
      {meta.label}
    </Badge>
  );
}

export function TypeBadge({ type }: { type: ReportType }) {
  return (
    <Badge tone={type === "lost" ? "rose" : "brand"} className="uppercase tracking-wide text-[10px]">
      {type}
    </Badge>
  );
}
