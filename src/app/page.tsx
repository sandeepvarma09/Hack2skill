import Link from "next/link";
import { ArrowRight, LayoutDashboard, PackagePlus, PackageSearch, ScanSearch } from "lucide-react";
import { Logo } from "@/components/layout/logo";

const reportOptions = [
  {
    href: "/report/lost",
    label: "Report a lost item",
    detail: "Describe what’s missing and where you last saw it.",
    icon: PackageSearch,
  },
  {
    href: "/report/found",
    label: "Report a found item",
    detail: "Share a photo and where you found it.",
    icon: PackagePlus,
  },
] as const;

export default function Home() {
  return (
    <div className="flex-1 bg-ink-50">
      <a
        href="#main"
        className="sr-only z-50 rounded-lg bg-white px-4 py-2 text-sm font-medium text-brand-800 shadow-lg ring-2 ring-brand-500 focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to main content
      </a>
      <header className="border-b border-ink-200 bg-white">
        <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 sm:px-8">
          <Logo />
          <nav aria-label="Quick links" className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Link href="/demo" className="text-sm font-semibold text-brand-700 underline focus-visible:outline-2 focus-visible:outline-brand-600">Try a sample case</Link>
            <Link href="/dashboard" className="inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-semibold text-ink-700 hover:bg-ink-100 focus-visible:outline-2 focus-visible:outline-brand-600">
              <LayoutDashboard aria-hidden="true" className="size-4" /> Dashboard
            </Link>
          </nav>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 pb-12 pt-7 outline-none sm:px-8 sm:pb-16 sm:pt-12">
        <div className="grid overflow-hidden rounded-3xl border border-ink-200 bg-white lg:grid-cols-[0.88fr_1.12fr]">
          <div className="flex flex-col justify-center bg-ink-950 px-6 py-9 text-white sm:px-10 sm:py-12 lg:px-12 lg:py-16">
            <h1 className="text-4xl font-semibold leading-[1.08] sm:text-5xl lg:text-6xl">
              Campus lost &amp; found
            </h1>
            <p className="mt-5 max-w-sm text-base leading-relaxed text-ink-300">
              Report an item, review possible matches, and use your private claim code to verify ownership.
            </p>
          </div>

          <section aria-labelledby="start-report" className="px-5 py-7 sm:px-9 sm:py-10">
            <h2 id="start-report" className="mb-4 text-xl font-semibold text-ink-950">Start a report</h2>
            <div className="space-y-3">
              {reportOptions.map(({ href, label, detail, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  className="group flex items-center gap-3 rounded-2xl border border-ink-200 bg-white p-4 transition-colors hover:border-brand-500 hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 sm:gap-4 sm:p-5"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-100 text-brand-800 sm:size-12">
                    <Icon aria-hidden="true" className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-ink-950">{label}</span>
                    <span className="mt-1 block text-sm text-ink-600">{detail}</span>
                  </span>
                  <ArrowRight aria-hidden="true" className="size-5 shrink-0 text-brand-700" />
                </Link>
              ))}
            </div>
          </section>
        </div>

        <section aria-labelledby="existing-reports" className="mt-5 flex flex-col gap-4 rounded-2xl border border-ink-200 bg-white px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div>
            <h2 id="existing-reports" className="text-xl font-semibold text-ink-950">Already filed a report?</h2>
            <p className="mt-1 text-sm text-ink-600">Look through likely matches to find your item.</p>
          </div>
          <Link href="/matches" className="inline-flex w-fit shrink-0 items-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600">
            <ScanSearch aria-hidden="true" className="size-4" /> Review AI matches
          </Link>
        </section>
      </main>
    </div>
  );
}
