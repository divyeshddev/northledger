import 'server-only';
import {
  canWrite,
  checkLimit,
  checkSeat,
  checkStorage,
  sanitizeOverrides,
  isPlanKey,
  type LimitCheck,
  type WorkspaceEntitlements,
} from '@northledger/domain/billing';
import type { MemberRole } from '@northledger/domain/permissions';
import { problems } from '../api/problem';
import { workflow } from '../services/workflows';

/**
 * The one server-side door for plan limits. Every handler that creates something a plan limits calls this BEFORE the write.
 * Entitlements come from the database (`workflow.workspace_billing_usage`), never from the request. The database separately
 * refuses all writes in a lapsed workspace (RLS), so this adds the plan LIMITS and a clear message; it cannot loosen anything.
 */
export type EntitlementCheck =
  | { kind: 'writable' }
  | { kind: 'corporations' }
  | { kind: 'seat'; role: MemberRole }
  | { kind: 'storage'; addingBytes: number };

interface Usage {
  mode: string;
  plan_key: string | null;
  entitlements: unknown;
  corporations: number;
  roles: string[];
  storage_bytes: number;
}

export function toEntitlements(
  u: Pick<Usage, 'mode' | 'plan_key' | 'entitlements'>,
): WorkspaceEntitlements {
  const mode =
    u.mode === 'active' || u.mode === 'lapsed' ? u.mode : u.mode === 'free' ? 'free' : 'lapsed';
  return {
    mode,
    planKey: u.plan_key && isPlanKey(u.plan_key) ? u.plan_key : 'free',
    overrides: sanitizeOverrides(u.entitlements),
  };
}

export function decide(e: WorkspaceEntitlements, u: Usage, check: EntitlementCheck): LimitCheck {
  switch (check.kind) {
    case 'writable':
      return canWrite(e)
        ? { allowed: true, limit: null, remaining: null, reason: 'ok' }
        : { allowed: false, limit: null, remaining: null, reason: 'read_only' };
    case 'corporations':
      return checkLimit(e, 'corporations', u.corporations);
    case 'seat':
      return checkSeat(e, u.roles as MemberRole[], check.role);
    case 'storage':
      return checkStorage(e, Number(u.storage_bytes), check.addingBytes);
  }
}

export async function assertEntitlement(
  workspaceId: string,
  check: EntitlementCheck,
): Promise<void> {
  const usage = await workflow<Usage>('workspace_billing_usage', { p_workspace_id: workspaceId });
  const result = decide(toEntitlements(usage), usage, check);
  if (result.allowed) return;
  if (result.reason === 'read_only')
    throw problems.forbidden(
      'This workspace is read-only because its subscription has lapsed. You can still read and export your records; renew the subscription to make changes.',
    );
  throw problems.conflict('Your plan limit has been reached. Upgrade your plan to add more.');
}
