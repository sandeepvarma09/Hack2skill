"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { REPORT_STATUSES, type ReportStatus } from "@/types";

const LABELS: Record<ReportStatus, string> = {
  open: "Open",
  matched: "Matched",
  verifying: "Verifying",
  recovered: "Recovered",
  closed: "Closed",
};

/** Admin control: PATCHes the report status, then refreshes server data. */
export function StatusSelect({ id, status }: { id: string; status: ReportStatus }) {
  const router = useRouter();
  const [value, setValue] = useState(status);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  async function change(next: ReportStatus) {
    const previous = value;
    setValue(next);
    setError(null);
    const res = await fetch(`/api/reports/${id}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: next }),
    });
    if (!res.ok) {
      setValue(previous);
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? "Update failed");
      return;
    }
    startTransition(() => router.refresh());
  }

  return (
    <div className="flex items-center gap-2">
      <select
        aria-label="Report status"
        value={value}
        onChange={(e) => change(e.target.value as ReportStatus)}
        className="rounded-md bg-white py-1 pl-2 pr-7 text-xs font-medium text-ink-800 ring-1 ring-inset ring-ink-200 focus:outline-none focus:ring-2 focus:ring-brand-500"
      >
        {REPORT_STATUSES.map((s) => (
          <option key={s} value={s}>
            {LABELS[s]}
          </option>
        ))}
      </select>
      {pending && <Loader2 className="size-3.5 animate-spin text-ink-500" />}
      {error && <span className="text-xs text-rose-600">{error}</span>}
    </div>
  );
}
