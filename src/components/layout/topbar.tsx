import { Menu } from "lucide-react";
import { Logo } from "./logo";

export function Topbar({ onMenu, menuOpen = false }: { onMenu: () => void; menuOpen?: boolean }) {
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-ink-200/70 bg-white/85 px-4 backdrop-blur sm:px-6 lg:hidden">
      <button
        id="app-nav-toggle"
        type="button"
        onClick={onMenu}
        className="rounded-md p-2 text-ink-600 hover:bg-ink-100"
        aria-label={menuOpen ? "Close navigation menu" : "Open navigation"}
        aria-expanded={menuOpen}
        aria-controls="app-sidebar"
      >
        <Menu className="size-5" />
      </button>
      <Logo />
    </header>
  );
}
