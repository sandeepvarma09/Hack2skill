import { cn } from "@/lib/utils";

export function scoreTone(score: number) {
  if (score >= 80) return { bar: "bg-brand-500", text: "text-brand-700", label: "Strong" };
  if (score >= 55) return { bar: "bg-amber-400", text: "text-amber-700", label: "Possible" };
  return { bar: "bg-rose-400", text: "text-rose-700", label: "Weak" };
}

export function ScoreBar({ score, label, className }: { score: number; label?: string; className?: string }) {
  const tone = scoreTone(score);
  return (
    <div className={className}>
      {label && (
        <div className="mb-1 flex justify-between text-xs">
          <span className="text-ink-600">{label}</span>
          <span className="font-medium tabular-nums text-ink-900">{score}</span>
        </div>
      )}
      <div
        className="h-1.5 overflow-hidden rounded-full bg-ink-100"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={score}
        aria-label={label ?? "Match score"}
      >
        <div className={cn("h-full rounded-full", tone.bar)} style={{ width: `${score}%` }} />
      </div>
    </div>
  );
}
