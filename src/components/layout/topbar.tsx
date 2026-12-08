import { Menu } from "lucide-react";
import { Logo } from "./logo";

export function Topbar({ onMenu }: { onMenu: () => void }) {
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-ink-200/70 bg-white/85 px-4 backdrop-blur sm:px-6 lg:hidden">
      <button type="button" onClick={onMenu} className="rounded-md p-2 text-ink-600 hover:bg-ink-100" aria-label="Open navigation">
        <Menu className="size-5" />
      </button>
      <Logo />
    </header>
  );
}
