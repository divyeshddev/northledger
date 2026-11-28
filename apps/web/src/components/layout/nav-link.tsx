'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Banknote,
  CalendarCheck,
  Percent,
  Coins,
  UserRoundCog,
  BookOpen,
  Briefcase,
  Building2,
  Clock,
  HandCoins,
  Car,
  FileMinus,
  FileSpreadsheet,
  Receipt,
  ReceiptText,
  FileText,
  FolderOpen,
  Landmark,
  LayoutDashboard,
  ListChecks,
  PencilLine,
  PieChart,
  Scale,
  ShieldCheck,
  Store,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { NavIconName, NavItem } from '@/lib/navigation';

const ICONS: Record<NavIconName, LucideIcon> = {
  dashboard: LayoutDashboard,
  team: Users,
  security: ShieldCheck,
  clients: Briefcase,
  contracts: FileText,
  time: Clock,
  suppliers: Store,
  tasks: CalendarCheck,
  documents: FolderOpen,
  corporation: Building2,
  shareholders: PieChart,
  bank: Landmark,
  balances: Scale,
  setup: ListChecks,
  invoices: ReceiptText,
  expenses: Receipt,
  loan: HandCoins,
  mileage: Car,
  ledger: BookOpen,
  adjust: PencilLine,
  receipts: Banknote,
  credits: FileMinus,
  payroll: UserRoundCog,
  dividends: Coins,
  gst: Percent,
  periods: CalendarCheck,
  reports: FileSpreadsheet,
};

export function NavLink({
  item,
  collapsed,
  onNavigate,
}: {
  item: NavItem;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
  const Icon = ICONS[item.icon];
  return (
    <Link
      href={item.href}
      aria-current={active ? 'page' : undefined}
      aria-label={collapsed ? item.label : undefined}
      title={collapsed ? item.label : undefined}
      onClick={onNavigate}
      className={cn(
        'flex h-10 items-center gap-3 rounded-md px-3 text-sm text-sidebar-muted-foreground transition-colors duration-(--nl-motion-fast) hover:bg-sidebar-active hover:text-sidebar-active-foreground pointer-coarse:min-h-11',
        active && 'bg-sidebar-active text-sidebar-active-foreground',
        collapsed && 'justify-center px-0',
      )}
    >
      <Icon aria-hidden className="size-4 shrink-0" />
      <span className={cn(collapsed && 'sr-only')}>{item.label}</span>
    </Link>
  );
}
