import type { Match, MatchView, Report } from "@/types";
import type { MatchResult } from "@/lib/matching/scoring";
import { getServiceClient } from "@/lib/supabase/server";
import { DbError, getItemsByIds } from "./items";
import { PUBLIC_MATCH_COLUMNS } from "./columns";

/** Data layer for matches. Server-only (service role; matches have no public RLS policy). */

const MATCH_COLUMNS = PUBLIC_MATCH_COLUMNS;

interface MatchRow {
  id: string;
  lost_item_id: string;
  found_item_id: string;
  matching_score: number | string;
  matching_explanation: string;
  score_breakdown: Match["breakdown"];
  matching_reasons: string[];
  confidence_label: Match["confidenceLabel"];
  coverage: number | string;
  explanation_source: Match["explanationSource"];
  verification_status: Match["verificationStatus"];
  recovery_status: Match["recoveryStatus"];
  workflow_status: Match["workflowStatus"];
  attempts_used: number;
  max_attempts: number;
  locked_until: string | null;
  created_at: string;
}

function toMatch(row: MatchRow): Match {
  return {
    id: row.id,
    lostReportId: row.lost_item_id,
    foundReportId: row.found_item_id,
    score: Math.round(Number(row.matching_score)),
    breakdown: row.score_breakdown,
    reasons: row.matching_reasons ?? [],
    explanation: row.matching_explanation,
    explanationSource: row.explanation_source,
    confidenceLabel: row.confidence_label,
    coverage: Number(row.coverage),
    verificationStatus: row.verification_status,
    recoveryStatus: row.recovery_status,
    workflowStatus: row.workflow_status,
    attemptsUsed: row.attempts_used,
    maxAttempts: row.max_attempts,
    lockedUntil: row.locked_until,
    createdAt: row.created_at,
  };
}

function wrap(action: string, error: { message: string; code?: string }): DbError {
  // 42703 = undefined column; PGRST204 = column missing from schema cache.
  if (error.code === "42703" || error.code === "PGRST204") {
    return new DbError(`${action}: run migrations 002_match_details.sql and 003_verification_recovery.sql in the Supabase SQL Editor first`, 503);
  }
  return new DbError(`${action}: ${error.message}`);
}

async function withReports(rows: MatchRow[]): Promise<MatchView[]> {
  const ids = [...new Set(rows.flatMap((r) => [r.lost_item_id, r.found_item_id]))];
  const reports = new Map<string, Report>((await getItemsByIds(ids)).map((r) => [r.id, r]));
  return rows.flatMap((row) => {
    const lost = reports.get(row.lost_item_id);
    const found = reports.get(row.found_item_id);
    return lost && found ? [{ match: toMatch(row), lost, found }] : [];
  });
}

export async function listMatchViews(limit = 50): Promise<MatchView[]> {
  const { data, error } = await getServiceClient()
    .from("matches")
    .select(MATCH_COLUMNS)
    .order("matching_score", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw wrap("Could not load matches", error);
  return withReports(data as MatchRow[]);
}

export async function listMatchViewsForItem(itemId: string): Promise<MatchView[]> {
  // Interpolated into a PostgREST filter below, so it must be a strict UUID.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(itemId)) {
    throw new DbError("Invalid report id", 400);
  }
  const { data, error } = await getServiceClient()
    .from("matches")
    .select(MATCH_COLUMNS)
    .or(`lost_item_id.eq.${itemId},found_item_id.eq.${itemId}`)
    .order("matching_score", { ascending: false });
  if (error) throw wrap("Could not load matches", error);
  return withReports(data as MatchRow[]);
}

export async function getMatchView(id: string): Promise<MatchView | null> {
  const { data, error } = await getServiceClient().from("matches").select(MATCH_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw wrap("Could not load match", error);
  if (!data) return null;
  return (await withReports([data as MatchRow]))[0] ?? null;
}

export interface MatchToSave {
  result: MatchResult;
  explanation: string;
  explanationSource: "ai" | "template";
}

/**
 * Inserts or refreshes scored pairs. Conflicts on (lost_item_id, found_item_id)
 * update only scoring fields, so verification/recovery progress is never reset.
 */
export async function upsertMatches(matches: MatchToSave[]): Promise<Match[]> {
  if (matches.length === 0) return [];
  const now = new Date().toISOString();
  const { data, error } = await getServiceClient()
    .from("matches")
    .upsert(
      matches.map(({ result, explanation, explanationSource }) => ({
        lost_item_id: result.lost_item_id,
        found_item_id: result.found_item_id,
        matching_score: result.matching_score,
        matching_explanation: explanation,
        score_breakdown: result.score_breakdown,
        matching_reasons: result.matching_reasons,
        scoring_version: result.scoring_version,
        confidence_label: result.confidence_label,
        coverage: result.coverage,
        explanation_source: explanationSource,
        updated_at: now,
      })),
      { onConflict: "lost_item_id,found_item_id" },
    )
    .select(MATCH_COLUMNS);
  if (error) throw wrap("Could not save matches", error);
  return (data as MatchRow[]).map(toMatch);
}
