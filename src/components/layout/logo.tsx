import Link from "next/link";
import { ScanSearch } from "lucide-react";
import { cn } from "@/lib/utils";

export function Logo({ inverted = false }: { inverted?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2.5">
      <span className="grid size-8 place-items-center rounded-lg bg-brand-500 text-white">
        <ScanSearch className="size-4.5" />
      </span>
      <span className={cn("text-sm font-semibold leading-tight", inverted ? "text-white" : "text-ink-950")}>
        Lost &amp; Found
        <span className={cn("block text-[11px] font-medium", inverted ? "text-brand-300" : "text-brand-600")}>
          AI Detective
        </span>
      </span>
    </Link>
  );
}
