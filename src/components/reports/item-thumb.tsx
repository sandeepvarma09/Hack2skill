import Image from "next/image";
import {
  Backpack,
  BookOpen,
  CreditCard,
  IdCard,
  KeyRound,
  Package,
  Shirt,
  Smartphone,
  Watch,
  type LucideIcon,
} from "lucide-react";
import type { Category, Report } from "@/types";
import { cn } from "@/lib/utils";

const categoryIcons: Record<Category, LucideIcon> = {
  electronics: Smartphone,
  bags: Backpack,
  wallets_cards: CreditCard,
  keys: KeyRound,
  id_documents: IdCard,
  clothing: Shirt,
  books_stationery: BookOpen,
  accessories: Watch,
  other: Package,
};

/** Shows the uploaded photo, or a category icon when no photo exists. */
export function ItemThumb({ report, className }: { report: Pick<Report, "imageUrl" | "category" | "itemName" | "type">; className?: string }) {
  const Icon = categoryIcons[report.category];
  return (
    <div
      className={cn(
        "relative grid shrink-0 place-items-center overflow-hidden rounded-lg",
        report.type === "lost" ? "bg-rose-50 text-rose-500" : "bg-brand-50 text-brand-600",
        className,
      )}
    >
      {report.imageUrl ? (
        <Image src={report.imageUrl} alt={report.itemName} fill sizes="160px" className="object-cover" />
      ) : (
        <Icon className="size-1/2 max-h-8 max-w-8" />
      )}
    </div>
  );
}
