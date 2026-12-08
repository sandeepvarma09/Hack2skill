import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { Suspense } from "react";
import { ReportForm } from "@/components/reports/report-form";
import { RequireSignIn } from "@/components/auth/require-sign-in";

export const metadata: Metadata = { title: "Report lost item · Lost & Found AI Detective" };

export default function ReportLostPage() {
  return (
    <>
      <PageHeader
        title="Report a lost item"
        description="Describe what you lost. The AI agents will compare it with every found report on campus."
      />
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-ink-100" />}>
        <RequireSignIn next="/report/lost">
          <ReportForm initialType="lost" />
        </RequireSignIn>
      </Suspense>
    </>
  );
}
