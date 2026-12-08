"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bot, X } from "lucide-react";
import { NAV_ITEMS } from "./nav-items";
import { Logo } from "./logo";
import { cn } from "@/lib/utils";

function NavLinks({ pathname, onNavigate }: { pathname: string | null; onNavigate: () => void }) {
  return NAV_ITEMS.map(({ href, label, icon: Icon }) => {
    const active = pathname !== null && (pathname === href || pathname.startsWith(`${href}/`));
    return (
      <Link
        key={href}
        href={href}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
          active ? "bg-white/10 text-white" : "hover:bg-white/5 hover:text-white",
        )}
      >
        <Icon className={cn("size-4.5", active ? "text-brand-300" : "text-ink-500")} />
        {label}
      </Link>
    );
  });
}

function ActiveNavLinks({ onNavigate }: { onNavigate: () => void }) {
  return <NavLinks pathname={usePathname()} onNavigate={onNavigate} />;
}

export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <>
      {/* Mobile overlay */}
      <div
        aria-hidden
        onClick={onClose}
        className={cn(
          "fixed inset-0 z-30 bg-ink-950/40 backdrop-blur-sm transition-opacity lg:hidden",
          open ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      />
      <aside
        id="app-sidebar"
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-ink-950 text-ink-300 transition-transform duration-200",
          "lg:visible lg:translate-x-0",
          open ? "visible translate-x-0" : "invisible -translate-x-full",
        )}
      >
        <div className="flex h-16 items-center justify-between px-5">
          <Logo inverted />
          <button
            id="app-nav-close"
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-ink-400 hover:bg-white/10 hover:text-white lg:hidden"
            aria-label="Close navigation"
          >
            <X className="size-5" />
          </button>
        </div>

        <nav className="mt-4 flex-1 space-y-1 px-3" aria-label="Main">
          {/* usePathname is URL data; Suspense lets dynamic routes prerender the shell. */}
          <Suspense fallback={<NavLinks pathname={null} onNavigate={onClose} />}>
            <ActiveNavLinks onNavigate={onClose} />
          </Suspense>
        </nav>

        <div className="m-3 rounded-xl bg-white/5 p-4 ring-1 ring-white/10">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Bot className="size-4 text-brand-300" />
            Agent pipeline
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-ink-400">
            Vision analyses photos, Detective ranks matches, Verification checks ownership, and Recovery tracks returns.
          </p>
        </div>
      </aside>
    </>
  );
}
