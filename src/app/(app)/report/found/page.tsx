import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { Suspense } from "react";
import { ReportForm } from "@/components/reports/report-form";
import { RequireSignIn } from "@/components/auth/require-sign-in";

export const metadata: Metadata = { title: "Report found item · Lost & Found AI Detective" };

export default function ReportFoundPage() {
  return (
    <>
      <PageHeader
        title="Report a found item"
        description="Thanks for helping. Upload a photo and the AI agents will look for the owner."
      />
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-ink-100" />}>
        <RequireSignIn next="/report/found">
          <ReportForm initialType="found" />
        </RequireSignIn>
      </Suspense>
    </>
  );
}
