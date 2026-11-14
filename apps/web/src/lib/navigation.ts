/** Icons are named, not passed: this data crosses from Server Components to Client Components. */
export type NavIconName = 'dashboard' | 'team' | 'security';

export interface NavItem {
  label: string;
  href: string;
  icon: NavIconName;
}
export interface NavGroup {
  label: string;
  items: NavItem[];
}

/**
 * Application navigation. CLAUDE.md §10.1: only routes that exist and work are listed. Spec 19.4's other groups
 * (Business, Finances, Insights, Organization) are added by the phase that builds each page. Hiding a link is a
 * convenience only: the page, the API and the database each enforce access themselves.
 */
export function buildAppNavigation({ canManageTeam }: { canManageTeam: boolean }): NavGroup[] {
  return [
    {
      label: 'Workspace',
      items: [{ label: 'Dashboard', href: '/dashboard', icon: 'dashboard' }],
    },
    {
      label: 'Settings',
      items: [
        ...(canManageTeam
          ? [{ label: 'Team', href: '/settings/team', icon: 'team' as const }]
          : []),
        { label: 'Security', href: '/settings/security', icon: 'security' as const },
      ],
    },
  ];
}

export const marketingNavigation = [
  { label: 'Features', href: '/features' },
  { label: 'Pricing', href: '/pricing' },
  { label: 'About', href: '/about' },
  { label: 'Contact', href: '/contact' },
] as const;
