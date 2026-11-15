import { describe, expect, it } from 'vitest';
import {
  CAPABILITIES,
  MEMBER_ROLES,
  canManageRole,
  removableRoles,
  capabilitiesOf,
  manageableRoles,
  matrixRows,
  roleHas,
  type Capability,
} from './matrix';

describe('permission matrix', () => {
  it('only the owner can transfer ownership, close the workspace or manage billing and security', () => {
    for (const c of [
      'ownership.transfer',
      'workspace.close',
      'billing.manage',
      'security.manage',
    ] as Capability[]) {
      expect(CAPABILITIES[c].roles).toEqual(['owner']);
    }
  });

  it('Viewer holds no write capability', () => {
    expect(capabilitiesOf('viewer').filter((c) => CAPABILITIES[c].write)).toEqual([]);
  });

  it('Bookkeeper cannot change roles or settings', () => {
    for (const c of [
      'member.manage',
      'member.manage_limited',
      'corporation.legal_settings',
      'workspace.rename',
    ] as Capability[]) {
      expect(roleHas('bookkeeper', c)).toBe(false);
    }
  });

  it('Admin cannot transfer ownership, delete the workspace or reach billing', () => {
    for (const c of [
      'ownership.transfer',
      'workspace.close',
      'billing.manage',
      'security.manage',
    ] as Capability[]) {
      expect(roleHas('admin', c)).toBe(false);
    }
  });

  it('Accountant cannot manage the team or billing and holds the review powers', () => {
    expect(roleHas('accountant', 'member.manage')).toBe(false);
    expect(roleHas('accountant', 'member.read')).toBe(false);
    expect(roleHas('accountant', 'billing.manage')).toBe(false);
    expect(roleHas('accountant', 'expense.review')).toBe(true);
    expect(roleHas('accountant', 'period.unlock')).toBe(true);
  });

  it('nobody may delete a financial record: no delete capability exists', () => {
    expect(Object.keys(CAPABILITIES).filter((k) => k.endsWith('.delete'))).toEqual([]);
  });

  it('role ceilings for member management', () => {
    expect(manageableRoles('owner')).toEqual(['admin', 'bookkeeper', 'accountant', 'viewer']);
    expect(manageableRoles('admin')).toEqual(['bookkeeper', 'viewer']);
    expect(manageableRoles('bookkeeper')).toEqual([]);
    expect(canManageRole('admin', 'admin')).toBe(false);
    expect(canManageRole('admin', 'accountant')).toBe(false);
    expect(canManageRole('owner', 'owner')).toBe(false);
  });

  it('access-reducing capabilities stay available when the workspace is read-only', () => {
    for (const c of [
      'member.remove',
      'member.remove_limited',
      'security.revoke',
      'billing.manage',
      'workspace.close',
    ] as Capability[]) {
      expect(CAPABILITIES[c].write, c).toBe(false);
    }
    expect(removableRoles('owner')).toEqual(['admin', 'bookkeeper', 'accountant', 'viewer']);
    expect(removableRoles('admin')).toEqual(['bookkeeper', 'viewer']);
    expect(removableRoles('accountant')).toEqual([]);
  });

  it('every capability is held by at least one role and every row is unique', () => {
    for (const [k, v] of Object.entries(CAPABILITIES)) expect(v.roles.length, k).toBeGreaterThan(0);
    const keys = matrixRows().map((r) => `${r.role}:${r.capability}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('the Owner holds every capability except the Accountant-only review powers', () => {
    const missing = Object.entries(CAPABILITIES)
      .filter(([, v]) => !(v.roles as readonly string[]).includes('owner'))
      .map(([k]) => k)
      .sort();
    expect(missing).toEqual([
      'expense.review',
      'member.manage_limited',
      'member.remove_limited',
      'payroll.review',
    ]);
    expect(MEMBER_ROLES).toHaveLength(5);
  });

  it('every role that can write time or contracts or documents can also read what the write rules consult (Phase 3 triggers)', () => {
    // private.time_entries_rules reads the contract under the caller's own row-level security; a role that may log time but not
    // read contracts would be refused by the database. Pinned here because the rule lives in SQL, not in this file.
    for (const role of MEMBER_ROLES) {
      if (roleHas(role, 'time.write'))
        expect(roleHas(role, 'contract.read'), `${role}: time.write needs contract.read`).toBe(
          true,
        );
      if (roleHas(role, 'client.write')) expect(roleHas(role, 'client.read'), role).toBe(true);
      if (roleHas(role, 'document.write'))
        expect(roleHas(role, 'document.read_sensitive'), role).toBe(true);
    }
  });
});
