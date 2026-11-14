/**
 * The permission matrix: the one place that says which role holds which capability.
 *
 * Source: docs/security/RLS-POLICIES.md §3 (spec Parts 6.2, 6.4, 33–35). The database table
 * `ref.role_capabilities` is seeded from this file by a migration; an integration test fails when
 * the two differ (`tests/integration/permission-matrix.test.ts`). API handlers, the UI and the
 * mobile app all read this module, so nothing decides access from a role name.
 *
 * Legend of the RLS-POLICIES table: ● allowed, ○ read only, ◐ limited, — denied. A "read" and a
 * "write" capability are separate names. Write capabilities are also switched off by the database
 * itself for suspended or closed workspaces and lapsed subscriptions (`is_write`).
 */

export const MEMBER_ROLES = ['owner', 'admin', 'bookkeeper', 'accountant', 'viewer'] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

export interface CapabilityDefinition {
  /** Roles that hold the capability. */
  readonly roles: readonly MemberRole[];
  /** Changes data (switched off when the workspace is suspended, closed or lapsed). */
  readonly write: boolean;
  /**
   * Evaluated against the workspace membership (not a corporation): invitations, members,
   * billing, creating corporations. Held only by members whose scope is "all corporations".
   */
  readonly workspaceLevel: boolean;
  /** One-line meaning, shown in docs and tests. */
  readonly note: string;
}

const O = 'owner',
  A = 'admin',
  B = 'bookkeeper',
  C = 'accountant',
  V = 'viewer';

function cap(
  roles: readonly MemberRole[],
  write: boolean,
  note: string,
  workspaceLevel = false,
): CapabilityDefinition {
  return { roles, write, workspaceLevel, note };
}

export const CAPABILITIES = {
  // ── Workspace level ────────────────────────────────────────────────────────────────────
  'workspace.rename': cap([O], true, 'Rename the workspace', true),
  'workspace.display_settings': cap(
    [O, A],
    true,
    'Workspace display settings (Admin: display only)',
    true,
  ),
  'workspace.close': cap(
    [O],
    false,
    'Close the workspace (never deletes statutory records); allowed while read-only',
    true,
  ),
  'ownership.transfer': cap([O], true, 'Transfer ownership (also needs MFA)', true),
  'billing.manage': cap(
    [O],
    false,
    'Billing and subscription; allowed while read-only so a lapsed owner can resubscribe',
    true,
  ),
  'security.manage': cap([O], true, 'Security settings, support-access grants', true),
  'member.read': cap([O, A], false, 'See members and invitations', true),
  'member.manage': cap([O], true, 'Invite, change and remove any non-owner member', true),
  'member.manage_limited': cap([A], true, 'Invite and change Bookkeepers and Viewers only', true),
  'member.remove': cap(
    [O],
    false,
    'Remove any non-owner member or revoke an invitation; allowed while read-only',
    true,
  ),
  'member.remove_limited': cap(
    [A],
    false,
    'Remove Bookkeepers and Viewers or revoke their invitations; allowed while read-only',
    true,
  ),
  'security.revoke': cap(
    [O],
    false,
    'Revoke a support-access grant; allowed while read-only',
    true,
  ),
  'corporation.create': cap([O, A], true, 'Create a corporation in the workspace', true),
  'audit.read_workspace': cap(
    [O, A],
    false,
    'Audit rows that belong to no corporation (invitations, roles)',
    true,
  ),

  // ── Corporation level ──────────────────────────────────────────────────────────────────
  'corporation.read': cap([O, A, B, C, V], false, 'See the corporation'),
  'corporation.legal_settings': cap(
    [O, A],
    true,
    'Legal name, BN, fiscal year, GST method, registration',
  ),
  'corporation.operational_settings': cap(
    [O, A],
    true,
    'Categories, numbering formats and similar',
  ),
  'audit.read': cap([O, A, C], false, 'Read the audit log of this corporation'),
  'document.read': cap([O, A, B, C, V], false, 'See documents that are not marked sensitive'),
  'document.read_sensitive': cap([O, A, B, C], false, 'See documents marked sensitive'),
  'document.write': cap([O, A, B, C], true, 'Upload, rename, archive documents'),

  // ── Business records (used from Phase 3 onward; seeded now so the matrix lives in one place)
  'client.read': cap([O, A, B, C, V], false, 'Clients and contacts'),
  'client.write': cap([O, A, B], true, 'Create and edit clients and contacts'),
  'contract.read': cap([O, A, B, C, V], false, 'Contracts'),
  'contract.write': cap([O, A], true, 'Create and edit contracts'),
  'time.read': cap([O, A, B, C, V], false, 'Time entries'),
  'time.write': cap([O, A, B], true, 'Create and edit time entries'),
  'supplier.read': cap([O, A, B, C, V], false, 'Suppliers'),
  'supplier.write': cap([O, A, B], true, 'Create and edit suppliers'),
  'invoice.read': cap([O, A, B, C, V], false, 'Invoices'),
  'invoice.write': cap([O, A, B], true, 'Create and edit draft invoices, issue, record payment'),
  'invoice.void': cap([O, A, C], true, 'Void invoice, issue credit note, write off'),
  'expense.read': cap([O, A, B, C, V], false, 'Expenses and receipts'),
  'expense.write': cap([O, A, B], true, 'Create and edit expenses, attach receipts'),
  'expense.review': cap([C], true, 'Mark expense reviewed, clear "accountant review required"'),
  'mileage.read': cap([O, A, B, C, V], false, 'Mileage and vehicles'),
  'mileage.write': cap([O, A, B], true, 'Create and edit mileage and vehicles'),
  'bank_account.read': cap([O, A, B, C], false, 'Bank and card account records and balances'),
  'bank_account.write': cap([O, A, C], true, 'Create and edit bank account records'),
  'loan.read': cap([O, A, B, C], false, 'Loans and corporate-tax instalment records'),
  'loan.write': cap([O, A, C], true, 'Record loan and instalment payments'),
  'reconciliation.write': cap([O, A, B, C], true, 'Manual reconciliation'),
  'shareholder_loan.read': cap([O, A, B, C], false, 'Shareholder loan account'),
  'shareholder_loan.write': cap([O, A, B, C], true, 'Shareholder loan quick actions'),
  'shareholder.read': cap([O, A, C], false, 'Shareholder records'),
  'shareholder.write': cap([O, A, C], true, 'Create and edit shareholder records'),
  'payroll.read': cap([O, A, B, C], false, 'Payroll data'),
  'payroll.write': cap([O, A], true, 'Create and approve payroll runs, employees'),
  'payroll.review': cap([C], true, 'Mark payroll items reviewed'),
  'dividend.read': cap([O, A, B, C], false, 'Dividends'),
  'dividend.write': cap([O, A], true, 'Declare and settle dividends'),
  'gst.read': cap([O, A, B, C, V], false, 'GST/HST worksheet (view)'),
  'gst.prepare': cap([O, A, B, C], true, 'Prepare the GST/HST worksheet'),
  'gst.file': cap([O, A, C], true, 'Mark a GST/HST period filed (locks it)'),
  'journal.adjust': cap([O, C], true, 'Post an adjusting journal entry'),
  'period.lock': cap([O, C], true, 'Lock a period'),
  'period.unlock': cap([O, C], true, 'Unlock a period (reason required, audited)'),
  'year.close': cap([O, C], true, 'Year-end close'),
  'opening_balance.write': cap([O, A, C], true, 'Set and edit opening balances'),
  'report.read': cap(
    [O, A, B, C],
    false,
    'Reports (P&L, balance sheet, trial balance, GL, aging, GST)',
  ),
  'report.read_limited': cap([O, A, B, C, V], false, 'Reports limited to non-sensitive categories'),
  'export.create': cap([O, A, B, C], false, 'Year-end package, CSV and PDF exports'),
  'task.read': cap([O, A, B, C, V], false, 'Tasks'),
  'task.write': cap([O, A, B, C], true, 'Create and edit tasks'),
  'import.write': cap([O, A, B], true, 'CSV import (create batch, reverse)'),
  'record.archive': cap([O, A], true, 'Archive a client, contract or supplier'),
} as const satisfies Record<string, CapabilityDefinition>;

export type Capability = keyof typeof CAPABILITIES;

export const CAPABILITY_KEYS = Object.keys(CAPABILITIES) as Capability[];

/** True when `role` holds `capability`. The server and the UI both call this. */
export function roleHas(role: MemberRole, capability: Capability): boolean {
  return (CAPABILITIES[capability].roles as readonly MemberRole[]).includes(role);
}

export function capabilitiesOf(role: MemberRole): Capability[] {
  return CAPABILITY_KEYS.filter((k) => roleHas(role, k));
}

/** Rows exactly as stored in `ref.role_capabilities`: (role, capability, is_write, workspace_level). */
export function matrixRows(): {
  role: MemberRole;
  capability: Capability;
  isWrite: boolean;
  workspaceLevel: boolean;
}[] {
  return CAPABILITY_KEYS.flatMap((capability) =>
    CAPABILITIES[capability].roles.map((role) => ({
      role,
      capability,
      isWrite: CAPABILITIES[capability].write,
      workspaceLevel: CAPABILITIES[capability].workspaceLevel,
    })),
  );
}

/**
 * Roles an actor may assign, invite or remove (RLS-POLICIES §3 note 2, §2 role ceiling).
 * Owner: any role except owner (ownership moves only by transfer). Admin: Bookkeeper and Viewer.
 * Nobody else manages members.
 */
export function manageableRoles(actor: MemberRole): MemberRole[] {
  if (roleHas(actor, 'member.manage')) return ['admin', 'bookkeeper', 'accountant', 'viewer'];
  if (roleHas(actor, 'member.manage_limited')) return ['bookkeeper', 'viewer'];
  return [];
}

export function canManageRole(actor: MemberRole, target: MemberRole): boolean {
  return manageableRoles(actor).includes(target);
}

/** Roles an actor may remove (or whose invitations they may revoke). Allowed even in a read-only workspace. */
export function removableRoles(actor: MemberRole): MemberRole[] {
  if (roleHas(actor, 'member.remove')) return ['admin', 'bookkeeper', 'accountant', 'viewer'];
  if (roleHas(actor, 'member.remove_limited')) return ['bookkeeper', 'viewer'];
  return [];
}
