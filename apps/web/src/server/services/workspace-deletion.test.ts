// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('../supabase/privileged', () => ({ privilegedClient: () => ({}) }));

const { runErasure, setRenewal } = await import('./workspace-deletion');

function fakeDb(overrides: Record<string, unknown> = {}) {
  const calls: string[] = [];
  const call = async <T>(fn: string, args: Record<string, unknown>): Promise<T> => {
    calls.push(fn);
    if (fn in overrides) {
      const v = overrides[fn];
      return (
        typeof v === 'function' ? (v as (a: Record<string, unknown>) => unknown)(args) : v
      ) as T;
    }
    return undefined as T;
  };
  return { call, calls };
}
const gateway = () => ({
  setCancelAtPeriodEnd: vi.fn(async () => {}),
  cancelSubscription: vi.fn(async () => {}),
});

describe('setRenewal', () => {
  it('stops renewal on every live subscription', async () => {
    const g = gateway();
    const db = fakeDb({ workspace_subscription_ids: ['sub_1', 'sub_2'] });
    expect(await setRenewal('w', false, { gateway: g, call: db.call })).toBe('ok');
    expect(g.setCancelAtPeriodEnd).toHaveBeenCalledWith('sub_1', true);
    expect(g.setCancelAtPeriodEnd).toHaveBeenCalledWith('sub_2', true);
  });
  it('resumes renewal when the deletion is cancelled', async () => {
    const g = gateway();
    const db = fakeDb({ workspace_subscription_ids: ['sub_1'] });
    await setRenewal('w', true, { gateway: g, call: db.call });
    expect(g.setCancelAtPeriodEnd).toHaveBeenCalledWith('sub_1', false);
  });
  it('is skipped without a subscription and reports a Stripe failure instead of throwing', async () => {
    expect(
      await setRenewal('w', false, {
        gateway: gateway(),
        call: fakeDb({ workspace_subscription_ids: [] }).call,
      }),
    ).toBe('skipped');
    const g = {
      ...gateway(),
      setCancelAtPeriodEnd: vi.fn(async () => {
        throw new Error('stripe down');
      }),
    };
    expect(
      await setRenewal('w', false, {
        gateway: g,
        call: fakeDb({ workspace_subscription_ids: ['sub_1'] }).call,
      }),
    ).toBe('failed');
  });
});

describe('runErasure', () => {
  it('cancels billing, deletes every file page, marks the files purged, then erases, in that order', async () => {
    const pages = [['a', 'b'], ['c'], []];
    const removed: string[][] = [];
    const g = gateway();
    const db = fakeDb({
      workspace_erasure_due: ['w1'],
      workspace_subscription_ids: ['sub_1'],
      workspace_storage_paths: () => pages.shift(),
    });
    const report = await runErasure({
      gateway: g,
      call: db.call,
      removeFiles: async (p) => void removed.push(p),
    });
    expect(report).toEqual({ erased: ['w1'], failed: [] });
    expect(g.cancelSubscription).toHaveBeenCalledWith('sub_1');
    expect(removed).toEqual([['a', 'b'], ['c']]);
    expect(db.calls.slice(-2)).toEqual(['mark_workspace_storage_purged', 'erase_workspace']);
  });
  it('never erases the rows when a file delete fails, and carries on with the next workspace', async () => {
    const db = fakeDb({
      workspace_erasure_due: ['w1', 'w2'],
      workspace_subscription_ids: [],
      workspace_storage_paths: (a: Record<string, unknown>) =>
        a.p_workspace_id === 'w1' && !a.p_after ? ['x'] : [],
    });
    const report = await runErasure({
      gateway: gateway(),
      call: db.call,
      removeFiles: async () => {
        throw new Error('bucket error');
      },
    });
    expect(report.failed).toEqual([{ workspaceId: 'w1', step: 'files' }]);
    expect(report.erased).toEqual(['w2']);
    expect(db.calls.filter((c) => c === 'erase_workspace')).toHaveLength(1);
  });
  it('does not touch the database when the subscription cannot be cancelled', async () => {
    const g = {
      ...gateway(),
      cancelSubscription: vi.fn(async () => {
        throw new Error('x');
      }),
    };
    const db = fakeDb({ workspace_erasure_due: ['w1'], workspace_subscription_ids: ['sub_1'] });
    const report = await runErasure({ gateway: g, call: db.call, removeFiles: async () => {} });
    expect(report.failed).toEqual([{ workspaceId: 'w1', step: 'billing' }]);
    expect(db.calls).not.toContain('erase_workspace');
  });
});
