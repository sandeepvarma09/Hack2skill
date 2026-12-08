import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { ReportForm } from "@/components/reports/report-form";

export const metadata: Metadata = { title: "Report found item · Lost & Found AI Detective" };

export default function ReportFoundPage() {
  return (
    <>
      <PageHeader
        title="Report a found item"
        description="Upload a photo and describe where you found the item. The Detective Agent will look for likely matches."
      />
      <ReportForm initialType="found" />
    </>
  );
}
