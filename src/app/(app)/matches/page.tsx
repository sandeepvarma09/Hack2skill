import type { Metadata } from "next";
import { connection } from "next/server";
import { Sparkles } from "lucide-react";
import { listMatchViews } from "@/lib/db/matches";
import { safeLoad } from "@/lib/db/safe-load";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { LoadError } from "@/components/ui/load-error";
import { ButtonLink } from "@/components/ui/button";
import { MatchCard } from "@/components/matches/match-card";

export const metadata: Metadata = { title: "AI matches · Lost & Found AI Detective" };

export default async function MatchesPage() {
  await connection();
  const result = await safeLoad(() => listMatchViews());

  return (
    <>
      <PageHeader
        title="AI match results"
        description="Possible matches ranked by the Detective Agent's weighted score. Ownership is never confirmed automatically."
      />
      {!result.ok ? (
        <LoadError {...result} />
      ) : result.data.length === 0 ? (
        <Card>
          <EmptyState
            icon={Sparkles}
            title="No matches yet"
            description="When a lost and a found report look alike, the Detective Agent lists them here."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <ButtonLink href="/report/lost">Report an item</ButtonLink>
                <ButtonLink href="/demo" variant="secondary">Try a sample case</ButtonLink>
              </div>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {result.data.map((v) => (
            <MatchCard key={v.match.id} {...v} />
          ))}
        </div>
      )}
    </>
  );
}
