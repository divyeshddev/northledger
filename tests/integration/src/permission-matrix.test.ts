// The TypeScript matrix (packages/domain) is the single source; ref.role_capabilities is seeded from it by a migration.
// This test fails the build when the two differ, and when the SQL role ceilings disagree with the TypeScript ones.
import { describe, expect, it } from 'vitest';
import {
  MEMBER_ROLES,
  canManageRole,
  matrixRows,
  removableRoles,
  type MemberRole,
} from '@northledger/domain/permissions';
import { db } from './harness';

describe('permission matrix drift', () => {
  it('ref.role_capabilities equals packages/domain/src/permissions/matrix.ts exactly', async () => {
    const rows = await db((c) =>
      c.query<{ role: string; capability: string; is_write: boolean; workspace_level: boolean }>(
        'select role::text, capability, is_write, workspace_level from ref.role_capabilities',
      ),
    );
    const fromDb = rows.rows
      .map((r) => `${r.role}|${r.capability}|${r.is_write}|${r.workspace_level}`)
      .sort();
    const fromTs = matrixRows()
      .map((r) => `${r.role}|${r.capability}|${r.isWrite}|${r.workspaceLevel}`)
      .sort();
    expect(fromDb).toEqual(fromTs);
  });

  it('the SQL role ceilings (invite, remove) agree with manageableRoles / removableRoles for every pair of roles', async () => {
    await db(async (c) => {
      await c.query('set role nl_definer'); // the function owner; postgres itself holds no EXECUTE on it
      for (const actor of MEMBER_ROLES) {
        for (const target of MEMBER_ROLES) {
          // role_may_invite is the pure role-to-role form of the invitation ceiling used at acceptance
          const r = await c.query<{ ok: boolean }>(
            'select private.role_may_invite($1::public.member_role, $2::public.member_role) as ok',
            [actor, target],
          );
          expect(r.rows[0]!.ok, `invite ${actor}->${target}`).toBe(
            canManageRole(actor as MemberRole, target as MemberRole),
          );
        }
      }
    });
    // removal ceilings: derive from the stored capabilities and compare with removableRoles
    await db(async (c) => {
      for (const actor of MEMBER_ROLES) {
        const caps = await c.query<{ capability: string }>(
          `select capability from ref.role_capabilities where role = $1::public.member_role and capability in ('member.remove','member.remove_limited')`,
          [actor],
        );
        const has = new Set(caps.rows.map((r) => r.capability));
        const sqlRemovable = MEMBER_ROLES.filter(
          (t) =>
            (has.has('member.remove') && t !== 'owner') ||
            (has.has('member.remove_limited') && ['bookkeeper', 'viewer'].includes(t)),
        );
        expect(sqlRemovable, `remove by ${actor}`).toEqual(removableRoles(actor as MemberRole));
      }
    });
  });
});
