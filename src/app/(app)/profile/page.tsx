import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { Inbox, LogOut, PackagePlus, PackageSearch } from "lucide-react";
import { getSessionUser } from "@/lib/auth/session";
import { listItems } from "@/lib/db/items";
import { safeLoad } from "@/lib/db/safe-load";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { LoadError } from "@/components/ui/load-error";
import { Button, ButtonLink } from "@/components/ui/button";
import { ReportRow } from "@/components/reports/report-row";

export const metadata: Metadata = { title: "My profile · Lost & Found AI Detective" };

export default async function ProfilePage() {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/profile");
  const reports = await safeLoad(() => listItems({ userId: user.id, limit: 100 }));

  return (
    <>
      <PageHeader title="My profile" description="Your Google account and the reports you submitted." />

      <Card className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center">
        {user.avatarUrl ? (
          <Image src={user.avatarUrl} alt="" width={64} height={64} className="size-16 rounded-full" />
        ) : (
          <span className="grid size-16 place-items-center rounded-full bg-brand-100 text-xl font-semibold text-brand-800">
            {(user.name ?? user.email ?? "?").slice(0, 1).toUpperCase()}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-semibold text-ink-950">{user.name ?? "Signed in"}</p>
          <p className="truncate text-sm text-ink-600">{user.email}</p>
          <p className="mt-1 text-xs text-ink-500">Signed in with Google</p>
        </div>
        <form action="/auth/signout" method="post">
          <Button type="submit" variant="secondary">
            <LogOut className="size-4" /> Sign out
          </Button>
        </form>
      </Card>

      <Card className="mt-6">
        <CardHeader title="My reports" description="Open a report to see its AI analysis and matches" />
        {!reports.ok ? (
          <div className="p-5">
            <LoadError {...reports} />
          </div>
        ) : reports.data.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title="No reports yet"
            description="Reports you submit while signed in appear here."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <ButtonLink href="/report/lost">
                  <PackageSearch className="size-4" /> Report lost
                </ButtonLink>
                <ButtonLink href="/report/found" variant="secondary">
                  <PackagePlus className="size-4" /> Report found
                </ButtonLink>
              </div>
            }
          />
        ) : (
          <ul className="divide-y divide-ink-100">
            {reports.data.map((r) => (
              <ReportRow key={r.id} report={r} />
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
