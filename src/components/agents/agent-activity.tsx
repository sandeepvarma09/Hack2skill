import { Bot, Eye, Route, ScanSearch, ShieldQuestion, Workflow, type LucideIcon } from "lucide-react";
import type { AgentRun, AgentRunAgent, AgentRunStatus } from "@/types";
import { Badge, type Tone } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { formatDateTime } from "@/lib/utils";

const AGENTS: Record<AgentRunAgent, { label: string; icon: LucideIcon }> = {
  orchestrator: { label: "Orchestrator", icon: Workflow },
  vision: { label: "Vision Agent", icon: Eye },
  detective: { label: "Detective Agent", icon: ScanSearch },
  verification: { label: "Verification Agent", icon: ShieldQuestion },
  recovery: { label: "Recovery Agent", icon: Route },
};

const STATUS_TONE: Record<AgentRunStatus, Tone> = { ok: "emerald", failed: "rose", skipped: "neutral", started: "sky" };

function Json({ label, value }: { label: string; value: Record<string, unknown> }) {
  if (Object.keys(value).length === 0) return null;
  return (
    <details className="group">
      <summary className="cursor-pointer select-none text-[11px] font-medium text-ink-500 hover:text-ink-800">{label}</summary>
      <pre className="mt-1 max-h-48 overflow-auto rounded-md bg-ink-950 p-2 font-mono text-[11px] leading-relaxed text-ink-100">
        {JSON.stringify(value, null, 2)}
      </pre>
    </details>
  );
}

/**
 * Real agent_runs rows, grouped by workflow. Renders nothing invented:
 * with no rows it shows an empty state.
 */
export function AgentActivityList({ runs }: { runs: AgentRun[] }) {
  if (runs.length === 0) {
    return <EmptyState icon={Bot} title="No agent runs yet" description="Runs appear here when the agents process a report or match." />;
  }
  const groups = new Map<string, AgentRun[]>();
  for (const run of runs) groups.set(run.workflowId, [...(groups.get(run.workflowId) ?? []), run]);

  return (
    <div className="divide-y divide-ink-100">
      {[...groups.entries()].map(([workflowId, group]) => (
        <div key={workflowId} className="px-5 py-4">
          <p className="mb-3 font-mono text-[10px] uppercase tracking-wide text-ink-500">Workflow {workflowId.slice(0, 8)}</p>
          <ol className="space-y-3 border-l border-ink-200 pl-4">
            {group.map((run) => {
              const meta = AGENTS[run.agent];
              const Icon = meta.icon;
              return (
                <li key={run.id} className="relative">
                  <span className="absolute -left-[25px] grid size-4 place-items-center rounded-full bg-white ring-1 ring-ink-200">
                    <Icon className="size-2.5 text-brand-600" />
                  </span>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium text-ink-900">{meta.label}</span>
                    <code className="text-xs text-ink-500">{run.operation}</code>
                    <Badge tone={STATUS_TONE[run.status]}>{run.status}</Badge>
                    {run.durationMs !== null && <span className="text-xs tabular-nums text-ink-500">{run.durationMs} ms</span>}
                    {run.model && <span className="font-mono text-[11px] text-ink-500">{run.model}</span>}
                    <span className="ml-auto text-[11px] text-ink-500">{formatDateTime(run.createdAt)}</span>
                  </div>
                  {run.error && <p className="mt-1 text-xs text-rose-600">{run.error}</p>}
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                    <Json label="Input" value={run.input} />
                    <Json label="Output" value={run.output} />
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      ))}
    </div>
  );
}

/** Card wrapper with a clear message when agent_runs is unavailable (e.g. migration 004 missing). */
export function AgentActivityCard({
  runs,
  error,
  description = "Real agent invocations with sanitised inputs and outputs",
}: {
  runs: AgentRun[] | null;
  error?: string | null;
  description?: string;
}) {
  return (
    <div className="rounded-xl bg-white ring-1 ring-ink-200/70">
      <div className="flex items-center gap-2 border-b border-ink-100 px-5 py-4">
        <Bot className="size-4 text-brand-600" />
        <div>
          <h2 className="text-sm font-semibold text-ink-900">Agent activity</h2>
          <p className="text-xs text-ink-500">{description}</p>
        </div>
      </div>
      {error ? <p className="px-5 py-4 text-sm text-amber-800">{error}</p> : <AgentActivityList runs={runs ?? []} />}
    </div>
  );
}
