"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ImagePlus, X } from "lucide-react";
import { validateImage } from "@/lib/report-schema";
import { cn } from "@/lib/utils";

export function ImageUpload({
  file,
  onChange,
  error,
  disabled = false,
}: {
  file: File | null;
  onChange: (file: File | null, error: string | null) => void;
  error?: string;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const uploadButtonRef = useRef<HTMLButtonElement>(null);
  const removeButtonRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  // Release the blob URL when the preview changes or the component unmounts.
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    if (restoreFocus.current) {
      restoreFocus.current = false;
      (previewUrl ? removeButtonRef.current : uploadButtonRef.current)?.focus();
    }
  }, [previewUrl]);

  function pick(next: File | undefined) {
    if (!next || disabled) return;
    const problem = validateImage(next);
    if (problem) {
      onChange(null, problem);
      setPreviewUrl(null);
      return;
    }
    restoreFocus.current = true;
    setPreviewUrl(URL.createObjectURL(next));
    onChange(next, null);
  }

  function clear() {
    restoreFocus.current = true;
    setPreviewUrl(null);
    onChange(null, null);
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <div>
      {file && previewUrl ? (
        <div className="relative overflow-hidden rounded-xl ring-1 ring-ink-200">
          {/* Local blob preview; next/image cannot optimise blob: URLs. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={previewUrl} alt="Selected item preview" className="h-64 w-full bg-ink-100 object-contain" />
          <div className="flex items-center justify-between gap-3 border-t border-ink-100 bg-white px-4 py-2.5 text-xs text-ink-600">
            <span className="truncate">
              {file.name} · {(file.size / 1024 / 1024).toFixed(2)} MB
            </span>
            <button
              ref={removeButtonRef}
              type="button"
              disabled={disabled}
              aria-label="Remove item photo"
              onClick={clear}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-rose-600 hover:bg-rose-50"
            >
              <X className="size-3.5" /> Remove
            </button>
          </div>
        </div>
      ) : (
        <button
          ref={uploadButtonRef}
          type="button"
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            pick(e.dataTransfer.files[0]);
          }}
          className={cn(
            "flex h-48 w-full flex-col items-center justify-center rounded-xl border-2 border-dashed text-center transition-colors",
            dragging ? "border-brand-400 bg-brand-50" : "border-ink-200 bg-ink-50/50 hover:border-brand-300 hover:bg-brand-50/40",
            error && "border-rose-300",
          )}
        >
          <span className="grid size-11 place-items-center rounded-full bg-white text-brand-600 shadow-sm ring-1 ring-ink-200">
            <ImagePlus className="size-5" />
          </span>
          <span className="mt-3 text-sm font-medium text-ink-800">Click to upload or drag a photo here</span>
          <span className="mt-1 text-xs text-ink-500">JPG, PNG or WebP · max 5 MB</span>
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={disabled}
        hidden
        onChange={(e) => {
          const selected = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          pick(selected);
        }}
      />
      <p id={errorId} role="status" className={error ? "mt-1.5 text-xs text-rose-600" : "sr-only"}>
        {error}
      </p>
    </div>
  );
}
