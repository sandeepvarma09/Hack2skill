import { ArrowRight, Eye, PackagePlus, PackageSearch, Route, ScanSearch, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { ButtonLink } from "@/components/ui/button";

const AGENTS = [
  {
    icon: Eye,
    name: "Vision Agent",
    text: "Reads each photo and extracts category, colour, brand and distinctive marks as structured data.",
  },
  {
    icon: ScanSearch,
    name: "Detective Agent",
    text: "Compares lost and found reports on visuals, description, place and time, then ranks matches with reasons.",
  },
  {
    icon: ShieldCheck,
    name: "Verification Agent",
    text: "Asks ownership questions built from private details the finder never sees.",
  },
  {
    icon: Route,
    name: "Recovery Agent",
    text: "Moves each case from match to handover, updates status and notifies both people.",
  },
];

const STEPS = ["Report with a photo", "AI analyses the image", "Ranked matches appear", "Owner proves it, item returns"];

export default function Home() {
  return (
    <div className="flex-1 bg-white">
      <a
        href="#main"
        className="sr-only z-50 rounded-lg bg-white px-4 py-2 text-sm font-medium text-brand-800 shadow-lg ring-2 ring-brand-500 focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to main content
      </a>
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Logo />
        <ButtonLink href="/dashboard" variant="secondary" size="sm">
          Open dashboard
        </ButtonLink>
      </header>

      <main id="main" tabIndex={-1} className="outline-none">
      <section className="relative overflow-hidden">
        <div
          aria-hidden
          className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,var(--color-brand-100),transparent_60%)]"
        />
        <div className="mx-auto max-w-6xl px-4 pb-20 pt-16 sm:px-6 sm:pt-24">
          <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-xs font-medium text-brand-700 ring-1 ring-brand-200">
            <span className="size-1.5 rounded-full bg-brand-500" /> Built for campuses and public spaces
          </p>
          <h1 className="mt-6 max-w-3xl text-4xl font-semibold tracking-tight text-ink-950 sm:text-6xl">
            Lost something on campus? <span className="text-brand-600">Four AI agents</span> start looking.
          </h1>
          <p className="mt-6 max-w-2xl text-lg text-ink-600">
            AI-powered matching of lost and found items. Upload a photo, and the platform compares it with every report,
            verifies the real owner and coordinates the handover.
          </p>
          <div className="mt-10 flex flex-col gap-3 sm:flex-row">
            <ButtonLink href="/report/lost" size="lg">
              <PackageSearch className="size-5" /> I lost something
            </ButtonLink>
            <ButtonLink href="/report/found" size="lg" variant="secondary">
              <PackagePlus className="size-5" /> I found something
            </ButtonLink>
          </div>

          <ol className="mt-16 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, i) => (
              <li key={step} className="flex items-center gap-3 rounded-xl bg-white/80 p-4 ring-1 ring-ink-200/70">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-ink-950 text-xs font-semibold text-white">
                  {i + 1}
                </span>
                <span className="text-sm font-medium text-ink-800">{step}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="bg-ink-950 py-20 text-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">One orchestrator, four specialised agents</h2>
          <p className="mt-3 max-w-2xl text-ink-400">
            Each agent does one job and passes structured JSON to the next. The orchestrator tracks every step and
            handles failures.
          </p>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {AGENTS.map(({ icon: Icon, name, text }) => (
              <div key={name} className="rounded-xl bg-white/5 p-5 ring-1 ring-white/10">
                <span className="grid size-10 place-items-center rounded-lg bg-brand-500/15 text-brand-300">
                  <Icon className="size-5" />
                </span>
                <h3 className="mt-4 font-semibold">{name}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-400">{text}</p>
              </div>
            ))}
          </div>
          <ButtonLink href="/dashboard" className="mt-10" size="lg">
            Explore the dashboard <ArrowRight className="size-5" />
          </ButtonLink>
        </div>
      </section>

      </main>

      <footer className="py-8 text-center text-xs text-ink-500">Lost &amp; Found AI Detective · Hackathon prototype</footer>
    </div>
  );
}
