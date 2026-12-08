/**
 * Match workflow state machine. Every status change goes through
 * assertTransition(). Pure module (no I/O) so it can be unit-tested.
 */
import type { Match, MatchView, RecoveryStatus, Report, ReportStatus, VerificationStatus } from "../../types";

export const WORKFLOW_STATUSES = [
  "potential_match",
  "verification_pending",
  "verification_passed",
  "manual_review",
  "recovery_in_progress",
  "recovered",
  "rejected",
] as const;

export type WorkflowStatus = (typeof WORKFLOW_STATUSES)[number];

export const TRANSITIONS: Record<WorkflowStatus, readonly WorkflowStatus[]> = {
  potential_match: ["verification_pending", "manual_review", "rejected"],
  verification_pending: ["verification_passed", "manual_review", "rejected"],
  manual_review: ["verification_pending", "verification_passed", "rejected"],
  verification_passed: ["recovery_in_progress", "rejected"],
  recovery_in_progress: ["recovered", "rejected"],
  recovered: [],
  rejected: [],
};

export class WorkflowError extends Error {
  readonly from: WorkflowStatus;
  readonly to: WorkflowStatus;
  constructor(from: WorkflowStatus, to: WorkflowStatus) {
    super(`Illegal workflow transition: ${from} -> ${to}`);
    this.name = "WorkflowError";
    this.from = from;
    this.to = to;
  }
}

export function canTransition(from: WorkflowStatus, to: WorkflowStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function assertTransition(from: WorkflowStatus, to: WorkflowStatus): void {
  if (!canTransition(from, to)) throw new WorkflowError(from, to);
}

export function isTerminal(status: WorkflowStatus): boolean {
  return TRANSITIONS[status].length === 0;
}

type WorkflowMirrors = {
  verification_status: VerificationStatus;
  recovery_status: RecoveryStatus;
};

const WORKFLOW_EFFECTS: Record<WorkflowStatus, WorkflowMirrors & { itemStatus: ReportStatus | null }> = {
  potential_match: { verification_status: "pending", recovery_status: "not_started", itemStatus: null },
  verification_pending: { verification_status: "in_progress", recovery_status: "not_started", itemStatus: "verifying" },
  verification_passed: { verification_status: "verified", recovery_status: "not_started", itemStatus: "verifying" },
  manual_review: { verification_status: "in_progress", recovery_status: "not_started", itemStatus: "verifying" },
  recovery_in_progress: { verification_status: "verified", recovery_status: "in_progress", itemStatus: "verifying" },
  recovered: { verification_status: "verified", recovery_status: "recovered", itemStatus: "recovered" },
  rejected: { verification_status: "rejected", recovery_status: "cancelled", itemStatus: null },
};

/** Legacy mirror columns kept in sync with workflow_status. */
export function mirrorsFor(status: WorkflowStatus): WorkflowMirrors {
  const { verification_status, recovery_status } = WORKFLOW_EFFECTS[status];
  return { verification_status, recovery_status };
}

const ITEM_RANK: Record<ReportStatus, number> = { open: 0, matched: 1, verifying: 2, recovered: 3, closed: 3 };

/** Item status implied by a match entering `status`, or null for no change. */
export function itemStatusFor(status: WorkflowStatus): ReportStatus | null {
  return WORKFLOW_EFFECTS[status].itemStatus;
}

/** Items only move forward: never downgrade (e.g. a recovered item stays recovered). */
export function shouldUpdateItem(current: ReportStatus, next: ReportStatus): boolean {
  return ITEM_RANK[next] > ITEM_RANK[current];
}

/** Statuses that may advance to the requested state in a database update. */
export function earlierItemStatuses(next: ReportStatus): ReportStatus[] {
  return (Object.keys(ITEM_RANK) as ReportStatus[]).filter((current) => shouldUpdateItem(current, next));
}

/** Build views from the current write results and the reports already loaded for ranking. */
export function pendingVerificationViews(
  matches: readonly Match[],
  reports: ReadonlyMap<string, Report>,
  minScore: number,
): MatchView[] {
  return matches.flatMap((match) => {
    if (match.workflowStatus !== "potential_match" || match.score < minScore) return [];
    const lost = reports.get(match.lostReportId);
    const found = reports.get(match.foundReportId);
    return lost && found ? [{ match, lost, found }] : [];
  });
}
