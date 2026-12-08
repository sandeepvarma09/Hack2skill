import type { MatchView } from "@/types";
import { DbError, setItemStatus } from "@/lib/db/items";
import { getMatchView, listMatchViewsForItem } from "@/lib/db/matches";
import { notify, recordEvent, updateMatchWorkflow, type Actor } from "@/lib/db/workflow";
import { assertTransition, isTerminal, itemStatusFor, mirrorsFor, shouldUpdateItem, type WorkflowStatus } from "./workflow";

/**
 * RECOVERY AGENT
 * Owns every workflow status change: validates the transition, updates the
 * match (+ legacy mirrors) and both items, logs a recovery event and records
 * in-app notifications. No email provider is configured, so notifications
 * are stored in-app only (recipient_ref = "item:<id>" until user accounts exist).
 */

const MESSAGES: Partial<Record<WorkflowStatus, { owner: string; finder: string }>> = {
  verification_pending: {
    owner: "A possible match was found for your lost item. Open it and answer the verification questions with your claim code.",
    finder: "A possible owner was identified for the item you found. Verification is in progress.",
  },
  manual_review: {
    owner: "Your claim was sent to campus staff for manual review.",
    finder: "A claim on the item you found is under staff review.",
  },
  verification_passed: {
    owner: "Verification passed. Staff will arrange the handover; bring your ID.",
    finder: "The claimant passed verification. Please hand the item to the lost & found desk.",
  },
  recovery_in_progress: {
    owner: "Handover is being arranged at the lost & found desk.",
    finder: "Handover is being arranged at the lost & found desk.",
  },
  recovered: { owner: "Your item has been returned. Case closed.", finder: "The item you found was returned to its owner. Thank you!" },
  rejected: { owner: "This possible match was not confirmed.", finder: "This possible match was closed." },
};

export async function transition(
  view: MatchView,
  to: WorkflowStatus,
  actor: Actor,
  options: { note?: string; detail?: Record<string, unknown> } = {},
): Promise<MatchView> {
  const from = view.match.workflowStatus;
  assertTransition(from, to);
  const ok = await updateMatchWorkflow(view.match.id, from, {
    workflow_status: to,
    ...mirrorsFor(to),
    workflow_note: options.note ?? null,
  });
  if (!ok) throw new DbError("This match was changed by another request. Reload and try again.", 409);

  const itemStatus = itemStatusFor(to);
  if (itemStatus) {
    for (const report of [view.lost, view.found]) {
      if (shouldUpdateItem(report.status, itemStatus)) await setItemStatus(report.id, itemStatus);
    }
  }

  await recordEvent(view.match.id, `status_changed`, actor, { from, to, note: options.note ?? null, ...options.detail });
  const message = MESSAGES[to];
  if (message) {
    await notify([
      { match_id: view.match.id, recipient_ref: `item:${view.lost.id}`, title: "Lost item update", body: message.owner },
      { match_id: view.match.id, recipient_ref: `item:${view.found.id}`, title: "Found item update", body: message.finder },
    ]);
  }
  const updated = await getMatchView(view.match.id);
  if (!updated) throw new DbError("Match disappeared during update", 500);
  return updated;
}

/** Applies a verification outcome from the Verification Agent. */
export async function handleVerificationResult(
  view: MatchView,
  result: { outcome: "passed" | "failed" | "uncertain"; exhausted: boolean; attemptsRemaining: number },
): Promise<MatchView> {
  if (result.outcome === "passed") {
    const passed = await transition(view, "verification_passed", "claimant", { detail: { reason: "answers verified" } });
    return transition(passed, "recovery_in_progress", "system");
  }
  if (result.outcome === "uncertain") {
    return transition(view, "manual_review", "system", { note: "Answers were partly correct; staff review required" });
  }
  if (result.exhausted) {
    return transition(view, "manual_review", "system", { note: "All verification attempts used; staff review required" });
  }
  await recordEvent(view.match.id, "verification_failed_attempt", "claimant", {
    attemptsRemaining: result.attemptsRemaining,
  });
  return view;
}

/** Admin decision on a match in manual review (or pending verification). */
export async function adminDecision(view: MatchView, decision: "approve" | "reject", note: string): Promise<MatchView> {
  if (decision === "reject") return transition(view, "rejected", "admin", { note });
  const passed = await transition(view, "verification_passed", "admin", { note });
  return transition(passed, "recovery_in_progress", "system");
}

/** Admin marks the item as physically returned. Closes competing matches. */
export async function markRecovered(view: MatchView, note: string): Promise<MatchView> {
  let current = view;
  if (current.match.workflowStatus === "verification_passed") {
    current = await transition(current, "recovery_in_progress", "admin", { note });
  }
  const done = await transition(current, "recovered", "admin", { note });

  for (const item of [done.lost, done.found]) {
    for (const other of await listMatchViewsForItem(item.id)) {
      if (other.match.id === done.match.id || isTerminal(other.match.workflowStatus)) continue;
      await transition(other, "rejected", "system", { note: "Item recovered through another match" });
    }
  }
  return done;
}
