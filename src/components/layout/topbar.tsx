"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronDown, LogIn, LogOut, Menu, Search, ShieldCheck, User } from "lucide-react";
import type { User as AuthUser } from "@supabase/supabase-js";
import { getAuthBrowserClient } from "@/lib/supabase/auth-browser";

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function Topbar({ onMenu }: { onMenu: () => void }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let supabase;
    try {
      supabase = getAuthBrowserClient();
    } catch {
      // Supabase not configured: stay signed out (deferred to avoid a synchronous setState in the effect).
      void Promise.resolve().then(() => setReady(true));
      return;
    }
    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user ?? null);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null));
    return () => sub.subscription.unsubscribe();
  }, []);

  // Close the menu on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const meta = user?.user_metadata ?? {};
  const name = (meta.full_name as string | undefined) ?? (meta.name as string | undefined) ?? user?.email ?? "Account";
  const avatar = (meta.avatar_url as string | undefined) ?? (meta.picture as string | undefined);

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-ink-200/70 bg-white/85 px-4 backdrop-blur sm:px-6">
      <button onClick={onMenu} className="rounded-md p-2 text-ink-600 hover:bg-ink-100 lg:hidden" aria-label="Open navigation">
        <Menu className="size-5" />
      </button>

      <form action="/matches" className="relative hidden max-w-md flex-1 sm:block" role="search">
        <label htmlFor="global-search" className="sr-only">
          Search matches
        </label>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-500" />
        <input
          id="global-search"
          type="search"
          placeholder="Search reports, locations, items…"
          disabled
          title="Search is not available in this prototype"
          className="h-9 w-full rounded-lg bg-ink-100/70 pl-9 pr-3 text-sm text-ink-900 placeholder:text-ink-500 outline-none disabled:cursor-not-allowed"
        />
      </form>

      <div className="ml-auto flex items-center gap-1">
        {!ready ? (
          <span className="h-8 w-24 animate-pulse rounded-lg bg-ink-100" aria-hidden />
        ) : !user ? (
          <Link
            href="/login"
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-brand-600 px-3 text-sm font-medium text-white hover:bg-brand-700"
          >
            <LogIn className="size-4" /> Sign in
          </Link>
        ) : (
          <div className="relative" ref={menuRef}>
            <button
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-haspopup="menu"
              aria-label={`Account menu for ${name}`}
              className="flex items-center gap-2 rounded-lg py-1 pl-1 pr-2 hover:bg-ink-100"
            >
              {avatar ? (
                <Image src={avatar} alt="" width={32} height={32} className="size-8 rounded-full" />
              ) : (
                <span className="grid size-8 place-items-center rounded-full bg-brand-100 text-xs font-semibold text-brand-800">
                  {initials(name)}
                </span>
              )}
              <span className="hidden max-w-40 truncate text-left text-sm font-medium text-ink-900 md:block">{name}</span>
              <ChevronDown className="hidden size-4 text-ink-500 md:block" />
            </button>
            {open && (
              <div role="menu" className="absolute right-0 mt-2 w-56 rounded-xl bg-white p-1.5 shadow-lg ring-1 ring-ink-200">
                <p className="truncate px-2.5 py-2 text-xs text-ink-500">{user.email}</p>
                <Link role="menuitem" href="/profile" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-ink-700 hover:bg-ink-100">
                  <User className="size-4 text-ink-500" /> My profile
                </Link>
                <Link role="menuitem" href="/admin" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-ink-700 hover:bg-ink-100">
                  <ShieldCheck className="size-4 text-ink-500" /> Staff admin
                </Link>
                <form action="/auth/signout" method="post">
                  <button role="menuitem" type="submit" className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-rose-700 hover:bg-rose-50">
                    <LogOut className="size-4" /> Sign out
                  </button>
                </form>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
