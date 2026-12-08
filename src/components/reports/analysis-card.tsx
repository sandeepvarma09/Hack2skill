"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Eye, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { CATEGORY_LABELS } from "@/types";
import type { StoredAnalysis } from "@/lib/agents/schemas";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScoreBar } from "@/components/matches/score-bar";
import { formatDateTime } from "@/lib/utils";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[110px_1fr] gap-3 py-2 text-sm">
      <dt className="text-ink-500">{label}</dt>
      <dd className="text-ink-900">{children}</dd>
    </div>
  );
}

function List({ items }: { items: string[] }) {
  if (items.length === 0) return <span className="text-ink-500">None visible</span>;
  return (
    <ul className="list-disc space-y-1 pl-4">
      {items.map((f) => (
        <li key={f}>{f}</li>
      ))}
    </ul>
  );
}

export function AnalysisCard({ reportId, analysis }: { reportId: string; analysis: StoredAnalysis | null }) {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, startTransition] = useTransition();

  async function run() {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch(`/api/reports/${reportId}/analyze`, { method: "POST" });
      const body = (await res.json().catch(() => null)) as { analysis?: StoredAnalysis; error?: string } | null;
      if (body?.analysis?.status === "failed") setError(body.analysis.error.message);
      else if (!res.ok) setError(body?.error ?? `Request failed (${res.status})`);
      startTransition(() => router.refresh());
    } catch {
      setError("Network error. Try again.");
    } finally {
      setRunning(false);
    }
  }

  const busy = running || refreshing;
  const action = (
    <Button size="sm" variant="secondary" onClick={run} disabled={busy}>
      {busy ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
      {analysis ? "Re-analyse" : "Analyse"}
    </Button>
  );

  return (
    <Card>
      <CardHeader title="AI Vision analysis" description="Extracted from the photo by the Vision Agent" action={action} />
      <div className="p-5">
        {busy && (
          <p role="status" className="mb-4 flex items-center gap-2 text-sm text-brand-700">
            <Loader2 className="size-4 animate-spin" /> Vision Agent is analysing the photo…
          </p>
        )}
        {error && (
          <p role="alert" className="mb-4 flex items-start gap-2 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {error}
          </p>
        )}

        {!analysis && !busy && (
          <div className="flex flex-col items-center py-6 text-center">
            <Eye className="size-8 text-ink-300" />
            <p className="mt-2 text-sm text-ink-600">This photo has not been analysed yet.</p>
          </div>
        )}

        {analysis?.status === "failed" && (
          <div className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">
            <p className="font-medium">Analysis failed: {analysis.error.message}</p>
            <p className="mt-1 text-amber-800">
              The report is saved with the details you entered manually. Use Re-analyse to try again.
            </p>
            <p className="mt-2 text-xs text-amber-700">Attempted {formatDateTime(analysis.attempted_at)}</p>
          </div>
        )}

        {analysis?.status === "completed" && (
          <>
            <dl className="divide-y divide-ink-100">
              <Row label="Category">{CATEGORY_LABELS[analysis.result.category]}</Row>
              <Row label="Object type">{analysis.result.object_type}</Row>
              <Row label="Colour">
                <span className="flex flex-wrap gap-1.5">
                  {analysis.result.color.map((c) => (
                    <Badge key={c}>{c}</Badge>
                  ))}
                </span>
              </Row>
              <Row label="Brand">{analysis.result.brand}</Row>
              <Row label="Shape">{analysis.result.shape}</Row>
              <Row label="Material">{analysis.result.material}</Row>
              <Row label="Features">
                <List items={analysis.result.distinguishing_features} />
              </Row>
              <Row label="Observations">
                <List items={analysis.result.additional_observations} />
              </Row>
            </dl>
            <ScoreBar
              className="mt-4"
              score={Math.round(analysis.result.confidence * 100)}
              label="Model confidence"
            />
            <p className="mt-4 flex flex-wrap items-center gap-1.5 text-xs text-ink-500">
              <Sparkles className="size-3.5 text-brand-600" />
              Analysed by Google Gemini · <span className="font-mono">{analysis.model}</span> ·{" "}
              {formatDateTime(analysis.analysed_at)}
            </p>
          </>
        )}
      </div>
    </Card>
  );
}
