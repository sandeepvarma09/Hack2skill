"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";

export function AppShell({ children }: { children: ReactNode }) {
  const [navOpen, setNavOpen] = useState(false);

  const wasOpen = useRef(false);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    if (!navOpen) {
      if (wasOpen.current && !desktop.matches) document.getElementById("app-nav-toggle")?.focus();
      wasOpen.current = false;
      return;
    }
    wasOpen.current = true;
    document.getElementById("app-nav-close")?.focus();
    const resetOnDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) setNavOpen(false);
    };
    desktop.addEventListener("change", resetOnDesktop);
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setNavOpen(false);
    };
    window.addEventListener("keydown", dismiss);
    return () => {
      window.removeEventListener("keydown", dismiss);
      desktop.removeEventListener("change", resetOnDesktop);
    };
  }, [navOpen]);

  return (
    <div className="min-h-screen">
      <a
        href="#main"
        inert={navOpen}
        className="sr-only z-50 rounded-lg bg-white px-4 py-2 text-sm font-medium text-brand-800 shadow-lg ring-2 ring-brand-500 focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to main content
      </a>
      <Sidebar open={navOpen} onClose={() => setNavOpen(false)} />
      <div className="lg:pl-64" inert={navOpen}>
        <Topbar menuOpen={navOpen} onMenu={() => setNavOpen((open) => !open)} />
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-7xl px-4 py-6 outline-none sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
