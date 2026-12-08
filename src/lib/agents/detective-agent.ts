import { GoogleGenAI } from "@google/genai";
import type { Match, Report } from "@/types";
import { getGeminiEnv } from "@/lib/env";
import { withModelFallback } from "./gemini-call";
import { DbError, getItem, listItems, markItemsMatched } from "@/lib/db/items";
import { listMatchExplanationsForItem, upsertMatches, type MatchToSave } from "@/lib/db/matches";
import { rankCandidates, SIGNAL_LABELS, type MatchableItem, type MatchResult, type SignalKey } from "@/lib/matching/scoring";

/**
 * DETECTIVE AGENT
 * 1. Loads the report and every active report of the opposite type.
 * 2. Scores each pair with the deterministic engine (src/lib/matching/scoring.ts).
 * 3. Asks Gemini only to WRITE an explanation for the top pairs; the score never
 *    depends on the LLM. Falls back to a template labelled "generated without AI".
 * 4. Upserts matches (no duplicates; verification/recovery progress kept) and
 *    marks open items as matched. Never confirms ownership.
 */

const MAX_MATCHES = 10;
/** Lost and found reports further apart than this are not compared. */
const CANDIDATE_WINDOW_DAYS = 60;
/** Only the best pair gets a Gemini explanation, keeping report creation fast. */
const AI_EXPLANATIONS = 1;
const EXPLAIN_LIMITS = { primaryMs: 8_000, fallbackMs: 10_000 };

export function toMatchable(report: Report): MatchableItem {
  return {
    id: report.id,
    type: report.type,
    status: report.status,
    category: report.category,
    itemName: report.itemName,
    description: report.description,
    colour: report.colour,
    brand: report.brand,
    location: report.location,
    occurredAt: report.occurredAt,
    vision: report.aiAnalysis?.status === "completed" ? report.aiAnalysis.result : null,
  };
}

export function templateExplanation(result: MatchResult): string {
  const top = result.matching_reasons.slice(0, 3).join("; ");
  return `Possible match (${result.confidence_label} confidence, explanation generated without AI): ${top || "few shared signals"}. Ownership is not confirmed.`;
}

async function aiExplanation(lost: Report, found: Report, result: MatchResult): Promise<string | null> {
  const env = getGeminiEnv();
  if (!env) return null;
  const signals = (Object.keys(result.score_breakdown) as SignalKey[])
    .map((k) => {
      const s = result.score_breakdown[k];
      return `- ${SIGNAL_LABELS[k]}: ${s.available ? `${Math.round((s.score ?? 0) * 100)}/100 (${s.detail})` : "not available"}`;
    })
    .join("\n");

  try {
    const ai = new GoogleGenAI({ apiKey: env.apiKey });
    const { value: response } = await withModelFallback(env, (model, signal) => ai.models.generateContent({
      model,
      contents: `LOST: ${lost.itemName}. ${lost.description} Colour: ${lost.colour}. Place: ${lost.location}.
FOUND: ${found.itemName}. ${found.description} Colour: ${found.colour}. Place: ${found.location}.
Score: ${result.matching_score}/100 (${result.confidence_label}).
Signals:
${signals}
Reasons: ${result.matching_reasons.join("; ")}`,
      config: {
        systemInstruction:
          "You explain why a lost item and a found item MIGHT be the same object, for a campus lost-and-found app. " +
          "Write at most 2 short sentences in plain English. Use only the facts given. Hedge (\"may\", \"possibly\"). " +
          "Never say ownership is confirmed. Do not mention private details. Do not repeat the numeric score.",
        abortSignal: signal,
      },
    }), EXPLAIN_LIMITS);
    const text = response.text?.trim();
    return text ? text.slice(0, 600) : null;
  } catch (err) {
    console.error("Detective Agent explanation failed; using template:", err instanceof Error ? err.message : err);
    return null;
  }
}

export interface DetectiveRun {
  itemId: string;
  candidatesScored: number;
  matches: MatchResult[];
}

export async function findMatchesForItem(itemId: string): Promise<DetectiveRun> {
  const item = await getItem(itemId);
  if (!item) throw new DbError("Report not found", 404);
  return (await matchReport(item)).summary;
}

interface ReportMatchingResult {
  summary: DetectiveRun;
  savedMatches: Match[];
  reports: ReadonlyMap<string, Report>;
}

/** Score an already loaded report and retain the records needed by the next workflow step. */
export async function matchReport(item: Report): Promise<ReportMatchingResult> {
  const itemId = item.id;
  const opposite = item.type === "lost" ? "found" : "lost";
  // Pre-filter in SQL: opposite type, still active, reported within the candidate
  // window. Scoring stays deterministic over the rows returned. Existing matches
  // load in parallel.
  const [candidates, existingExplanations] = await Promise.all([
    listItems({
      type: opposite,
      statuses: ["open", "matched"],
      window: { around: item.occurredAt, days: CANDIDATE_WINDOW_DAYS },
      limit: 200,
    }),
    listMatchExplanationsForItem(itemId),
  ]);
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const ranked = rankCandidates(toMatchable(item), candidates.map(toMatchable), MAX_MATCHES);

  // Reuse stored explanations when the score has not changed: no LLM call, same text.
  const existing = new Map(existingExplanations.map((match) => [`${match.lostReportId}:${match.foundReportId}`, match]));

  const toSave: MatchToSave[] = [];
  for (const [index, result] of ranked.entries()) {
    const previous = existing.get(`${result.lost_item_id}:${result.found_item_id}`);
    if (previous && previous.score === result.matching_score && previous.explanation) {
      toSave.push({ result, explanation: previous.explanation, explanationSource: previous.explanationSource });
      continue;
    }
    const other = byId.get(item.type === "lost" ? result.found_item_id : result.lost_item_id)!;
    const [lost, found] = item.type === "lost" ? [item, other] : [other, item];
    const ai = index < AI_EXPLANATIONS ? await aiExplanation(lost, found, result) : null;
    toSave.push(
      ai
        ? { result, explanation: ai, explanationSource: "ai" }
        : { result, explanation: templateExplanation(result), explanationSource: "template" },
    );
  }

  const savedMatches = await upsertMatches(toSave);
  // Only medium/high-confidence pairs move items from "open" to "matched".
  const strong = ranked.filter((r) => r.confidence_label !== "low");
  if (strong.length > 0) {
    await markItemsMatched([itemId, ...strong.map((r) => (item.type === "lost" ? r.found_item_id : r.lost_item_id))]);
  }
  byId.set(itemId, item);
  return {
    summary: { itemId, candidatesScored: candidates.length, matches: ranked },
    savedMatches,
    reports: byId,
  };
}
