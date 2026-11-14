import { LayoutDashboard, type LucideIcon } from 'lucide-react';

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}
export interface NavGroup {
  label: string;
  items: NavItem[];
}

/**
 * Application navigation. CLAUDE.md §10.1: only routes that exist and work are listed. Spec 19.4's other
 * groups (Business, Finances, Insights, Organization, Settings) are added by the phase that builds each page.
 */
export const appNavigation: NavGroup[] = [
  {
    label: 'Workspace',
    items: [{ label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard }],
  },
];

export const marketingNavigation = [
  { label: 'Features', href: '/features' },
  { label: 'Pricing', href: '/pricing' },
  { label: 'About', href: '/about' },
  { label: 'Contact', href: '/contact' },
] as const;
