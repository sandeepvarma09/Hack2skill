import type { StoredAnalysis } from "@/lib/agents/schemas";
import type { ConfidenceLabel, SignalKey, SignalScore } from "@/lib/matching/scoring";
import type { WorkflowStatus } from "@/lib/agents/workflow";

export type ReportType = "lost" | "found";

export const REPORT_STATUSES = ["open", "matched", "verifying", "recovered", "closed"] as const;

export type ReportStatus = (typeof REPORT_STATUSES)[number];

export type MatchStatus = WorkflowStatus;

export const CATEGORIES = [
  "electronics",
  "bags",
  "wallets_cards",
  "keys",
  "id_documents",
  "clothing",
  "books_stationery",
  "accessories",
  "other",
] as const;

export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  electronics: "Electronics",
  bags: "Bags & Backpacks",
  wallets_cards: "Wallets & Cards",
  keys: "Keys",
  id_documents: "ID & Documents",
  clothing: "Clothing",
  books_stationery: "Books & Stationery",
  accessories: "Accessories",
  other: "Other",
};

export interface Report {
  id: string;
  type: ReportType;
  itemName: string;
  category: Category;
  description: string;
  colour: string;
  brand: string | null;
  location: string;
  /** ISO timestamp of when the item was lost or found. */
  occurredAt: string;
  imageUrl: string | null;
  status: ReportStatus;
  /** Null until authentication exists. */
  reporterName: string | null;
  /** Vision Agent output from items.ai_analysis; absent on preview data. */
  aiAnalysis?: StoredAnalysis | null;
  /** Seeded demo record (items.is_demo). */
  isDemo?: boolean;
  createdAt: string;
}

export type VerificationStatus = "pending" | "in_progress" | "verified" | "rejected";
export type RecoveryStatus = "not_started" | "in_progress" | "recovered" | "cancelled";

export interface Match {
  id: string;
  lostReportId: string;
  foundReportId: string;
  /** Weighted overall score, 0–100 (deterministic, see src/lib/matching/scoring.ts). */
  score: number;
  breakdown: Record<SignalKey, SignalScore>;
  reasons: string[];
  explanation: string;
  explanationSource: "ai" | "template";
  confidenceLabel: ConfidenceLabel;
  coverage: number;
  verificationStatus: VerificationStatus;
  recoveryStatus: RecoveryStatus;
  workflowStatus: WorkflowStatus;
  attemptsUsed: number;
  maxAttempts: number;
  lockedUntil: string | null;
  createdAt: string;
}

export interface MatchView {
  match: Match;
  lost: Report;
  found: Report;
}

/** Status shown in the UI: the workflow status. */
export function matchDisplayStatus(m: Pick<Match, "workflowStatus">): MatchStatus {
  return m.workflowStatus;
}

export type AgentRunAgent = "orchestrator" | "vision" | "detective" | "verification" | "recovery";
export type AgentRunStatus = "started" | "ok" | "failed" | "skipped";

/** One real agent invocation from agent_runs (sanitised summaries only). */
export interface AgentRun {
  id: string;
  workflowId: string;
  agent: AgentRunAgent;
  operation: string;
  itemId: string | null;
  matchId: string | null;
  status: AgentRunStatus;
  input: Record<string, unknown>;
  output: Record<string, unknown>;
  error: string | null;
  model: string | null;
  durationMs: number | null;
  createdAt: string;
}
