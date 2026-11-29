/** Icons are named, not passed: this data crosses from Server Components to Client Components. */
export type NavIconName =
  | 'dashboard'
  | 'team'
  | 'security'
  | 'clients'
  | 'contracts'
  | 'time'
  | 'suppliers'
  | 'tasks'
  | 'documents'
  | 'corporation'
  | 'shareholders'
  | 'bank'
  | 'balances'
  | 'setup'
  | 'invoices'
  | 'expenses'
  | 'loan'
  | 'mileage'
  | 'ledger'
  | 'adjust'
  | 'receipts'
  | 'credits'
  | 'payroll'
  | 'dividends'
  | 'gst'
  | 'periods'
  | 'reports';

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
export interface NavAccess {
  canManageTeam: boolean;
  canExport: boolean;
  canManageBilling: boolean;
  canRunSetup: boolean;
  canReadShareholders: boolean;
  canReadBankAccounts: boolean;
  canReadOpeningBalances: boolean;
  canReadShareholderLoan: boolean;
  canReadMileage: boolean;
  canAdjust: boolean;
  canReadAccounting: boolean;
  canReadPayroll: boolean;
  canReadDividends: boolean;
  canReadGst: boolean;
  canReadReports: boolean;
  canSeeSupportAccess: boolean;
  canCloseWorkspace: boolean;
  canImport: boolean;
}

export function buildAppNavigation(access: NavAccess): NavGroup[] {
  return [
    {
      label: 'Workspace',
      items: [
        { label: 'Dashboard', href: '/dashboard', icon: 'dashboard' },
        ...(access.canRunSetup
          ? [{ label: 'Guided setup', href: '/setup', icon: 'setup' as const }]
          : []),
      ],
    },
    {
      label: 'Business',
      items: [
        { label: 'Clients', href: '/clients', icon: 'clients' },
        { label: 'Contracts', href: '/contracts', icon: 'contracts' },
        { label: 'Time', href: '/time', icon: 'time' },
        { label: 'Suppliers', href: '/suppliers', icon: 'suppliers' },
        { label: 'Tasks', href: '/tasks', icon: 'tasks' },
        { label: 'Documents', href: '/documents', icon: 'documents' },
      ],
    },
    {
      label: 'Finances',
      items: [
        { label: 'Invoices', href: '/invoices', icon: 'invoices' },
        { label: 'Receipts', href: '/receipts', icon: 'receipts' },
        { label: 'Credit notes', href: '/credit-notes', icon: 'credits' },
        { label: 'Expenses', href: '/expenses', icon: 'expenses' },
        ...(access.canReadMileage
          ? [{ label: 'Mileage', href: '/mileage', icon: 'mileage' as const }]
          : []),
        ...(access.canAdjust
          ? [{ label: 'Adjusting entry', href: '/adjustments', icon: 'adjust' as const }]
          : []),
        ...(access.canReadShareholderLoan
          ? [{ label: 'Shareholder loan', href: '/shareholder-loan', icon: 'loan' as const }]
          : []),
        ...(access.canReadReports
          ? [{ label: 'Reports', href: '/reports', icon: 'reports' as const }]
          : []),
      ],
    },
    {
      label: 'Compensation and tax',
      items: [
        ...(access.canReadPayroll
          ? [{ label: 'Payroll', href: '/payroll', icon: 'payroll' as const }]
          : []),
        ...(access.canReadDividends
          ? [{ label: 'Dividends', href: '/dividends', icon: 'dividends' as const }]
          : []),
        ...(access.canReadGst
          ? [{ label: 'GST/HST', href: '/gst-hst', icon: 'gst' as const }]
          : []),
        { label: 'Periods and year end', href: '/year-end', icon: 'periods' as const },
      ],
    },
    {
      label: 'Settings',
      items: [
        { label: 'Corporation', href: '/settings/corporation', icon: 'corporation' },
        ...(access.canReadShareholders
          ? [
              {
                label: 'Shareholders',
                href: '/settings/shareholders',
                icon: 'shareholders' as const,
              },
            ]
          : []),
        ...(access.canReadBankAccounts
          ? [{ label: 'Bank accounts', href: '/settings/bank-accounts', icon: 'bank' as const }]
          : []),
        ...(access.canReadAccounting
          ? [
              {
                label: 'Accounting setup',
                href: '/settings/accounting',
                icon: 'ledger' as const,
              },
            ]
          : []),
        ...(access.canReadOpeningBalances
          ? [
              {
                label: 'Opening balances',
                href: '/settings/opening-balances',
                icon: 'balances' as const,
              },
            ]
          : []),
        ...(access.canManageTeam
          ? [{ label: 'Team', href: '/settings/team', icon: 'team' as const }]
          : []),
        ...(access.canImport
          ? [{ label: 'Import clients', href: '/settings/import', icon: 'clients' as const }]
          : []),
        ...(access.canExport
          ? [{ label: 'Export data', href: '/settings/export', icon: 'documents' as const }]
          : []),
        ...(access.canManageBilling
          ? [{ label: 'Billing', href: '/settings/billing', icon: 'credits' as const }]
          : []),
        { label: 'Security', href: '/settings/security', icon: 'security' as const },
        ...(access.canSeeSupportAccess
          ? [
              {
                label: 'Support access',
                href: '/settings/support-access',
                icon: 'security' as const,
              },
            ]
          : []),
        ...(access.canCloseWorkspace
          ? [
              {
                label: 'Close workspace',
                href: '/settings/close-workspace',
                icon: 'setup' as const,
              },
            ]
          : []),
        ...(access.canManageBilling
          ? [
              {
                label: 'Delete workspace',
                href: '/settings/delete-workspace',
                icon: 'security' as const,
              },
            ]
          : []),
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
