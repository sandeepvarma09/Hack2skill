import { LayoutDashboard, PackageSearch, PackagePlus, Sparkles, ShieldCheck, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/report/lost", label: "Report lost item", icon: PackageSearch },
  { href: "/report/found", label: "Report found item", icon: PackagePlus },
  { href: "/matches", label: "AI matches", icon: Sparkles },
  { href: "/admin", label: "Admin", icon: ShieldCheck },
];
