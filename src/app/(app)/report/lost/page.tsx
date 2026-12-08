import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { ReportForm } from "@/components/reports/report-form";

export const metadata: Metadata = { title: "Report lost item · Lost & Found AI Detective" };

export default function ReportLostPage() {
  return (
    <>
      <PageHeader
        title="Report a lost item"
        description="Describe what you lost and add a photo. Save your private claim code to verify ownership if a match appears."
      />
      <ReportForm initialType="lost" />
    </>
  );
}
