import Link from "next/link";
import { rankCandidates, type MatchableItem } from "@/lib/matching/scoring";
import { checkAnswer } from "@/lib/verification/answers";

export const metadata = { title: "Sample recovery | Lost & Found AI Detective" };

const lost: MatchableItem = {
  id: "sample-lost",
  status: "open",
  type: "lost",
  category: "bags",
  itemName: "Navy laptop backpack",
  description: "Navy canvas backpack with an orange zipper pull and a padded laptop sleeve.",
  colour: "Navy",
  brand: null,
  location: "Central Library second floor",
  occurredAt: "2026-11-20T09:00:00Z",
  vision: null,
};
const found: MatchableItem = {
  ...lost,
  id: "sample-found",
  type: "found",
  description: "Navy canvas backpack with an orange zipper pull, left near a library desk.",
  occurredAt: "2026-11-20T10:00:00Z",
};
const bottle: MatchableItem = {
  ...found,
  id: "sample-bottle",
  category: "other",
  itemName: "Steel water bottle",
  description: "Silver water bottle with a dent near the cap.",
  colour: "Silver",
  location: "Sports hall",
};

export default function DemoPage() {
  const [match] = rankCandidates(lost, [found, bottle]);
  const answer = "A purple astronomy sticker";
  const result = checkAnswer("purple astronomy sticker", answer);

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-5 py-10 sm:px-8">
      <nav aria-label="Demo navigation" className="flex flex-wrap gap-4 text-sm font-medium">
        <Link href="/" className="text-brand-700 underline">Home</Link>
        <Link href="/report/lost" className="text-brand-700 underline">Report a lost item</Link>
      </nav>
      <header>
        <h1 className="text-3xl font-semibold text-ink-950">Sample lost-item recovery</h1>
        <p className="mt-2 text-ink-700">Explore a fictional case. No account, database records, or AI key are needed for this sample.</p>
      </header>
      <ol className="space-y-4">
        <li className="rounded-xl border border-ink-200 bg-white p-5">
          <h2 className="font-semibold text-ink-950">Report the item</h2>
          <p className="mt-2 text-sm text-ink-700">{lost.itemName} · {lost.location}</p>
          <p className="mt-1 text-sm text-ink-700">{lost.description}</p>
        </li>
        <li className="rounded-xl border border-ink-200 bg-white p-5">
          <h2 className="font-semibold text-ink-950">Review the match</h2>
          {match ? (
            <>
              <p className="mt-2 text-sm text-ink-700">Top candidate score <strong>{Math.round(match.matching_score)}/100</strong>. Ownership still needs verification.</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-700">
                {match.matching_reasons.map((reason, index) => <li key={index}>{reason}</li>)}
              </ul>
            </>
          ) : <p className="mt-2 text-sm text-ink-700">No candidate reached the matching threshold.</p>}
        </li>
        <li className="rounded-xl border border-ink-200 bg-white p-5">
          <h2 className="font-semibold text-ink-950">Verify ownership</h2>
          <p className="mt-2 text-sm text-ink-700">Sample question: What is inside the front pocket?</p>
          <p className="mt-1 text-sm text-ink-700">Sample answer: Purple astronomy sticker. Answer check: {result === "match" ? "matched" : "needs review"}.</p>
        </li>
        <li className="rounded-xl border border-ink-200 bg-white p-5">
          <h2 className="font-semibold text-ink-950">Confirm the handover</h2>
          <p className="mt-2 text-sm text-ink-700">In this example, campus staff return the backpack at the library desk and mark the case recovered. Real cases stay open until staff confirm the handover.</p>
        </li>
      </ol>
    </main>
  );
}
