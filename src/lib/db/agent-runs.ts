import type { AgentRun, AgentRunAgent, AgentRunStatus } from "@/types";
import { getServiceClient } from "@/lib/supabase/server";
import { sanitize, sanitizeRecord } from "@/lib/agents/sanitize";
import { DbError } from "./items";

/** SERVER ONLY. agent_runs has RLS with no policies. */

const COLUMNS =
  "id, workflow_id, agent, operation, item_id, match_id, status, input_summary, output_summary, error, model, duration_ms, created_at";

export interface NewAgentRun {
  workflowId: string;
  agent: AgentRunAgent;
  operation: string;
  itemId?: string | null;
  matchId?: string | null;
  status: AgentRunStatus;
  input?: Record<string, unknown>;
  output?: Record<string, unknown>;
  error?: string | null;
  model?: string | null;
  durationMs?: number | null;
}

/** Writes one log row. Never throws: logging must not break the workflow. */
export async function logAgentRun(run: NewAgentRun): Promise<void> {
  try {
    const errorSummary = run.error ? sanitize(run.error) : null;
    const { error } = await getServiceClient()
      .from("agent_runs")
      .insert({
        workflow_id: run.workflowId,
        agent: run.agent,
        operation: run.operation,
        item_id: run.itemId ?? null,
        match_id: run.matchId ?? null,
        status: run.status,
        input_summary: sanitizeRecord(run.input ?? {}),
        output_summary: sanitizeRecord(run.output ?? {}),
        error: typeof errorSummary === "string" ? errorSummary : null,
        model: run.model ?? null,
        duration_ms: run.durationMs ?? null,
      });
    if (error) console.error("agent_runs insert failed:", error.message);
  } catch (err) {
    console.error("agent_runs insert failed:", err instanceof Error ? err.message : err);
  }
}

function toRun(r: Record<string, unknown>): AgentRun {
  return {
    id: r.id as string,
    workflowId: r.workflow_id as string,
    agent: r.agent as AgentRunAgent,
    operation: r.operation as string,
    itemId: (r.item_id as string | null) ?? null,
    matchId: (r.match_id as string | null) ?? null,
    status: r.status as AgentRunStatus,
    input: (r.input_summary as Record<string, unknown>) ?? {},
    output: (r.output_summary as Record<string, unknown>) ?? {},
    error: (r.error as string | null) ?? null,
    model: (r.model as string | null) ?? null,
    durationMs: (r.duration_ms as number | null) ?? null,
    createdAt: r.created_at as string,
  };
}

function fail(error: { message: string; code?: string }): DbError {
  if (error.code === "42P01" || error.code === "PGRST205") {
    return new DbError("Agent activity unavailable: run supabase/migrations/004_agent_runs_demo.sql in the Supabase SQL Editor", 503);
  }
  return new DbError(`Could not load agent activity: ${error.message}`);
}

async function query(filter: { column?: "item_id" | "match_id" | "workflow_id"; value?: string; limit: number }): Promise<AgentRun[]> {
  let q = getServiceClient().from("agent_runs").select(COLUMNS).order("created_at", { ascending: !filter.column ? false : true }).limit(filter.limit);
  if (filter.column && filter.value) q = q.eq(filter.column, filter.value);
  const { data, error } = await q;
  if (error) throw fail(error);
  return (data ?? []).map(toRun);
}

/** Runs for an item, including the whole workflows that item started. */
export async function listRunsForItem(itemId: string): Promise<AgentRun[]> {
  const direct = await query({ column: "item_id", value: itemId, limit: 50 });
  const workflowIds = [...new Set(direct.map((r) => r.workflowId))];
  if (workflowIds.length === 0) return [];
  const { data, error } = await getServiceClient()
    .from("agent_runs")
    .select(COLUMNS)
    .in("workflow_id", workflowIds)
    .order("created_at")
    .limit(100);
  if (error) throw fail(error);
  return (data ?? []).map(toRun);
}

export const listRunsForMatch = (matchId: string) => query({ column: "match_id", value: matchId, limit: 100 });
export const listRecentRuns = (limit = 40) => query({ limit });
