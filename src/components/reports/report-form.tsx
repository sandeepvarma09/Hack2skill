"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Copy, KeyRound, Loader2, Lock, PackagePlus, PackageSearch, Sparkles } from "lucide-react";
import { CATEGORIES, CATEGORY_LABELS, type Report, type ReportType } from "@/types";
import { reportSchema, type ReportInput } from "@/lib/report-schema";
import type { VisionErrorCode, VisionResult } from "@/lib/agents/schemas";
import { Card } from "@/components/ui/card";
import { Button, ButtonLink } from "@/components/ui/button";
import { ImageUpload } from "./image-upload";
import { cn } from "@/lib/utils";

type FieldErrors = Partial<Record<keyof ReportInput | "image", string>>;
type PhotoAnalysisResponse = Extract<VisionResult, { ok: true }> | { error?: string; code?: VisionErrorCode };

type SavedReport = { item: Report; matchCount: number | null; claimCode: string | null };
type ReportResponse = {
  item?: Report;
  error?: string;
  details?: Record<string, string[]>;
  matching?: { status: "completed" | "failed"; count: number };
  claimCode?: string | null;
};

const inputClass =
  "block w-full rounded-lg border-0 bg-white px-3 py-2 text-sm text-ink-900 ring-1 ring-inset ring-ink-200 placeholder:text-ink-500 focus:outline-none focus:ring-2 focus:ring-brand-500";

function fieldAccessibility(name: keyof ReportInput, error?: string, hasHint = false) {
  return {
    "aria-invalid": error ? true : undefined,
    "aria-describedby": [error || hasHint ? `${name}-message` : null, name === "privateDetails" ? "private-details-hint" : null].filter(Boolean).join(" ") || undefined,
  };
}

function Field({
  label,
  name,
  error,
  hint,
  optional,
  children,
  className,
  labelClassName,
}: {
  label: string;
  name: string;
  error?: string;
  hint?: string;
  optional?: boolean;
  children: ReactNode;
  className?: string;
  labelClassName?: string;
}) {
  return (
    <div className={className}>
      <label htmlFor={name} className={cn("mb-1.5 flex items-center gap-2 text-sm font-medium text-ink-800", labelClassName)}>
        {label}
        {optional && <span className="text-xs font-normal text-current opacity-80">Optional</span>}
      </label>
      {children}
      {error ? (
        <p id={`${name}-message`} className="mt-1.5 text-xs text-rose-600">{error}</p>
      ) : (
        hint && <p id={`${name}-message`} className="mt-1.5 text-xs text-ink-500">{hint}</p>
      )}
    </div>
  );
}

export function ReportForm({ initialType }: { initialType: ReportType }) {
  const [type, setType] = useState<ReportType>(initialType);
  const [image, setImage] = useState<File | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [savedReport, setSavedReport] = useState<SavedReport | null>(null);
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const feedbackRef = useRef<HTMLElement>(null);
  const focusFeedback = useRef(false);
  const registerFeedback = useCallback((element: HTMLElement | null) => {
    feedbackRef.current = element;
  }, []);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestion, setSuggestion] = useState<string | null>(null);

  useEffect(() => {
    if (focusFeedback.current && feedbackRef.current) {
      focusFeedback.current = false;
      feedbackRef.current.focus();
    }
  }, [errors, savedReport, serverError]);

  /** Suggests values for empty fields using the selected photo. */
  async function suggestFromPhoto() {
    if (!image || !formRef.current) return;
    setSuggesting(true);
    setSuggestion(null);
    try {
      const body = new FormData();
      body.set("image", image);
      const res = await fetch("/api/vision/analyze", { method: "POST", body });
      const result = (await res.json().catch(() => null)) as PhotoAnalysisResponse | null;
      if (!res.ok || !result || !("ok" in result) || !result.ok) {
        const message = result && "error" in result ? result.error : undefined;
        const unavailable = result && "code" in result && result.code === "not_configured";
        setSuggestion(unavailable
          ? "Photo analysis is off. Enter the item details manually to find matches."
          : `Photo analysis unavailable: ${message ?? `request failed (${res.status})`}. Enter the details manually.`);
        return;
      }
      const form = formRef.current?.elements;
      if (!form) return;
      const set = (name: string, value: string) => {
        const el = form.namedItem(name);
        if ((el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) && !el.value && value) {
          el.value = value;
        }
      };
      const d = result.data;
      set("category", d.category);
      set("colour", d.color.join(", "));
      if (d.brand !== "Unknown") set("brand", d.brand);
      set("itemName", d.object_type);
      set("description", [d.object_type, ...d.distinguishing_features].join(". "));
      setSuggestion(`Suggested details from the photo by Gemini (${Math.round(d.confidence * 100)}% confidence). Check and edit before submitting.`);
    } catch {
      setSuggestion("AI analysis unavailable: network error. Fill the fields manually.");
    } finally {
      setSuggesting(false);
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting || suggesting) return;
    setServerError(null);
    const formData = new FormData(e.currentTarget);
    // datetime-local has no timezone; send an ISO string from the browser's zone.
    const localDate = String(formData.get("occurredAt") ?? "");
    if (localDate && !Number.isNaN(Date.parse(localDate))) {
      formData.set("occurredAt", new Date(localDate).toISOString());
    }
    const data = Object.fromEntries(formData);
    const result = reportSchema.safeParse({ ...data, type });

    const next: FieldErrors = {};
    if (!result.success) {
      for (const issue of result.error.issues) {
        const key = issue.path[0] as keyof ReportInput;
        next[key] ??= issue.message;
      }
    }
    if (!image) next.image = errors.image ?? "Add a photo of the item";

    setErrors(next);
    if (!result.success || !image) {
      focusFeedback.current = true;
      return;
    }

    formData.set("type", type);
    formData.set("image", image);
    setSubmitting(true);
    try {
      const res = await fetch("/api/reports", { method: "POST", body: formData });
      const body = (await res.json().catch(() => null)) as ReportResponse | null;
      if (!res.ok || !body?.item) {
        const fieldErrors: FieldErrors = {};
        for (const [key, messages] of Object.entries(body?.details ?? {})) {
          fieldErrors[key as keyof ReportInput] = messages[0];
        }
        focusFeedback.current = true;
        setErrors(fieldErrors);
        setServerError(body?.error ?? `Request failed (${res.status})`);
        return;
      }
      focusFeedback.current = true;
      setSavedReport({
        item: body.item,
        matchCount: body.matching?.status === "completed" ? (body.matching.count ?? 0) : null,
        claimCode: body.claimCode ?? null,
      });
    } catch {
      focusFeedback.current = true;
      setServerError("Network error. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (savedReport) {
    const { item: submitted, matchCount, claimCode } = savedReport;
    return (
      <Card className="mx-auto max-w-xl p-8 text-center">
        <CheckCircle2 className="mx-auto size-12 text-brand-500" />
        <h2 ref={registerFeedback} tabIndex={-1} className="mt-4 text-lg font-semibold text-ink-950">Report saved</h2>
        <p className="mt-2 text-sm text-ink-600">
          <strong>{submitted.itemName}</strong> was saved with its photo.
        </p>
        {submitted.aiAnalysis?.status === "completed" && (
          <p className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-brand-50 px-2 py-1 text-xs font-medium text-brand-800">
            <Sparkles className="size-3.5" /> Vision Agent identified: {submitted.aiAnalysis.result.object_type}
          </p>
        )}
        {claimCode && (
          <div className="mt-5 rounded-xl bg-ink-950 p-4 text-left text-ink-200">
            <p className="flex items-center gap-2 text-sm font-semibold text-white">
              <KeyRound className="size-4 text-brand-300" /> Your claim code
            </p>
            <div className="mt-2 flex items-center gap-2">
              <code className="flex-1 rounded-md bg-white/10 px-3 py-2 font-mono text-lg tracking-wider text-white">{claimCode}</code>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(claimCode);
                    setCopied(true);
                  } catch {
                    setCopied(false);
                  }
                }}
              >
                <Copy className="size-3.5" /> {copied ? "Copied" : "Copy"}
              </Button>
            </div>
            <p className="mt-2 text-xs text-ink-400">
              Save this code privately. It is displayed once and unlocks ownership verification for this lost report’s matches.
            </p>
          </div>
        )}
        {matchCount === null ? (
          <p className="mt-3 text-sm text-ink-700">AI matching did not complete. Open the report to review Agent activity.</p>
        ) : (
          <p className="mt-3 text-sm text-ink-700">
            Detective Agent: {matchCount === 0 ? "no possible matches yet. You will see them when similar reports arrive." : (
              <Link href="/matches" className="font-medium text-brand-700 underline">
                {matchCount} possible {matchCount === 1 ? "match" : "matches"} found
              </Link>
            )}
          </p>
        )}
        {submitted.aiAnalysis?.status === "failed" && (
          <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {submitted.aiAnalysis.error.code === "not_configured"
              ? "Your photo was saved. Matching uses the details you entered."
              : `Photo analysis failed (${submitted.aiAnalysis.error.message}). Your report is saved. You can retry from the report page.`}
          </p>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <ButtonLink href={`/reports/${submitted.id}`}>View report and Agent activity</ButtonLink>
          <Button
            variant="secondary"
            onClick={() => {
              setSavedReport(null);
              setImage(null);
              setErrors({});
              setSuggestion(null);
              setCopied(false);
            }}
          >
            Submit another report
          </Button>
        </div>
      </Card>
    );
  }

  const isLost = type === "lost";

  return (
    <form ref={formRef} onSubmit={handleSubmit} noValidate className="report-layout grid gap-6">
      <Card className="space-y-6 p-5 sm:p-6">
        {!serverError && Object.values(errors).some(Boolean) && (
          <p ref={registerFeedback} tabIndex={-1} className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
            Check the highlighted report fields and photo before submitting.
          </p>
        )}
        <fieldset disabled={submitting}>
          <legend className="mb-1.5 text-sm font-medium text-ink-800">Report type</legend>
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-ink-100 p-1">
            {(["lost", "found"] as const).map((t) => {
              const Icon = t === "lost" ? PackageSearch : PackagePlus;
              const active = type === t;
              return (
                <label key={t}>
                  <input
                    type="radio"
                    name="type"
                    value={t}
                    checked={active}
                    onChange={() => setType(t)}
                    className="peer sr-only"
                  />
                  <span className={cn(
                    "flex cursor-pointer items-center justify-center gap-2 rounded-lg py-2 text-sm font-medium transition peer-focus-visible:outline-2 peer-focus-visible:outline-brand-500",
                    active ? "bg-white text-ink-950 shadow-sm" : "text-ink-500 hover:text-ink-800",
                  )}>
                    <Icon aria-hidden="true" className={cn("size-4", active && (t === "lost" ? "text-rose-500" : "text-brand-600"))} />
                    I {t} something
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <Field label="Item name" name="itemName" error={errors.itemName}>
          <input id="itemName" name="itemName" required {...fieldAccessibility("itemName", errors.itemName)} className={inputClass} placeholder="e.g. Black HP laptop backpack" />
        </Field>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Category" name="category" error={errors.category}>
            <select id="category" name="category" required {...fieldAccessibility("category", errors.category)} defaultValue="" className={inputClass}>
              <option value="" disabled>
                Select a category
              </option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Colour" name="colour" error={errors.colour}>
            <input id="colour" name="colour" required {...fieldAccessibility("colour", errors.colour)} className={inputClass} placeholder="e.g. Black" />
          </Field>
          <Field label="Brand" name="brand" optional error={errors.brand}>
            <input id="brand" name="brand" {...fieldAccessibility("brand", errors.brand)} className={inputClass} placeholder="e.g. HP" />
          </Field>
          <Field
            label={isLost ? "Date & time lost" : "Date & time found"}
            name="occurredAt"
            error={errors.occurredAt}
          >
            <input id="occurredAt" name="occurredAt" required {...fieldAccessibility("occurredAt", errors.occurredAt)} type="datetime-local" className={inputClass} />
          </Field>
        </div>

        <Field
          label={isLost ? "Last seen location" : "Where you found it"}
          name="location"
          error={errors.location}
        >
          <input id="location" name="location" required {...fieldAccessibility("location", errors.location)} className={inputClass} placeholder="e.g. Central Library, 2nd floor" />
        </Field>

        <Field
          label="Description"
          name="description"
          error={errors.description}
          hint="Visible features help matching: stickers, scratches, keychains, contents."
        >
          <textarea id="description" name="description" required {...fieldAccessibility("description", errors.description, true)} rows={4} className={inputClass} />
        </Field>

        {isLost && (
          <div className="rounded-xl bg-ink-950 p-4 text-ink-200">
            <Field
              label="Private ownership details"
              name="privateDetails"
              labelClassName="text-white"
              optional
              error={errors.privateDetails}
            >
              <textarea
                id="privateDetails"
                name="privateDetails"
                {...fieldAccessibility("privateDetails", errors.privateDetails)}
                rows={3}
                className={cn(inputClass, "bg-ink-900 text-white ring-ink-700 placeholder:text-ink-500")}
                placeholder="e.g. Lock-screen photo is a beach; inner pocket has a library card ending 4521"
              />
            </Field>
            <p id="private-details-hint" className="mt-2 flex items-start gap-1.5 text-xs text-ink-400">
              <Lock className="mt-0.5 size-3.5 shrink-0 text-brand-300" />
              Private. Never shown to finders. Used only to create verification questions.
            </p>
          </div>
        )}
      </Card>

      <div className="report-photo-panel space-y-4">
        <Card className="p-5 sm:p-6">
          <h2 className="mb-1 text-sm font-semibold text-ink-900">Item photo</h2>
          <p className="mb-4 text-xs text-ink-500">
            {isLost ? "Use any photo of the item you have." : "Take a clear photo of the item you found."}
          </p>
          <ImageUpload
            file={image}
            disabled={suggesting || submitting}
            error={errors.image}
            onChange={(file, error) => {
              setImage(file);
              setSuggestion(null);
              setErrors((prev) => ({ ...prev, image: error ?? undefined }));
            }}
          />
          {image && (
            <Button type="button" variant="secondary" className="mt-3 w-full" onClick={suggestFromPhoto} disabled={suggesting || submitting}>
              {suggesting ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4 text-brand-600" />}
              {suggesting ? "Analysing photo…" : "Fill details from photo (AI)"}
            </Button>
          )}
          <p aria-live="polite" className="mt-2 text-xs text-ink-600">
            {suggestion}
          </p>
        </Card>
        {serverError && (
          <div ref={registerFeedback} tabIndex={-1} className="flex items-start gap-2 rounded-lg bg-rose-50 p-3 text-sm text-rose-700 ring-1 ring-rose-200">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            {serverError}
          </div>
        )}
        <Button type="submit" size="lg" className="w-full" disabled={submitting || suggesting}>
          {submitting ? (
            <>
              <Loader2 className="size-4 animate-spin" /> Saving report…
            </>
          ) : (
            <>Submit {type} report</>
          )}
        </Button>
        <p className="text-center text-xs text-ink-500">
          Your photo appears on the public report.{" "}
          <Link href="/dashboard" className="underline">
            Back to dashboard
          </Link>
        </p>
      </div>
    </form>
  );
}
