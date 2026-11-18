import { describe, expect, it } from 'vitest';
import {
  PLANS,
  canExport,
  canWrite,
  checkLimit,
  countedSeats,
  hasFeature,
  resolve,
  type WorkspaceEntitlements,
} from './plans';

const ws = (
  planKey: WorkspaceEntitlements['planKey'],
  mode: WorkspaceEntitlements['mode'] = 'active',
  overrides?: WorkspaceEntitlements['overrides'],
): WorkspaceEntitlements => ({
  planKey,
  mode,
  overrides,
});

describe('plans and entitlements', () => {
  it('the free plan restricts nothing while the product is free', () => {
    const e = ws('free', 'free');
    expect(checkLimit(e, 'corporations', 999).allowed).toBe(true);
    expect(hasFeature(e, 'advancedReports')).toBe(true);
    expect(PLANS.free.limits).toEqual({ corporations: null, members: null, storageGb: null });
  });
  it('a limit is enforced exactly at the boundary', () => {
    const e = ws('starter');
    expect(checkLimit(e, 'corporations', 0)).toMatchObject({ allowed: true, remaining: 1 });
    expect(checkLimit(e, 'corporations', 1)).toMatchObject({
      allowed: false,
      remaining: 0,
      reason: 'limit_reached',
    });
    expect(checkLimit(e, 'members', 1, 2).allowed).toBe(false);
  });
  it('adding several at once is refused if they do not all fit', () => {
    expect(checkLimit(ws('business'), 'members', 8, 3).allowed).toBe(false);
    expect(checkLimit(ws('business'), 'members', 8, 2).allowed).toBe(true);
  });
  it('overrides replace only the keys they name', () => {
    const e = ws('starter', 'active', { limits: { corporations: 3 }, features: { mileage: true } });
    expect(resolve(e).limits).toEqual({ corporations: 3, members: 1, storageGb: 1 });
    expect(hasFeature(e, 'mileage')).toBe(true);
    expect(hasFeature(e, 'payrollHistory')).toBe(false);
  });
  it('a lapsed workspace is read-only but can still export; nothing can be added', () => {
    const e = ws('business', 'lapsed');
    expect(canWrite(e)).toBe(false);
    expect(canExport(e)).toBe(true);
    expect(checkLimit(e, 'members', 0)).toMatchObject({ allowed: false, reason: 'read_only' });
  });
  it('accountant seats are free and do not count against the members limit', () => {
    expect(countedSeats(['owner', 'accountant', 'accountant', 'viewer'])).toBe(2);
    expect(countedSeats(['accountant'])).toBe(0);
  });
  it('an unknown plan key gets the strictest plan, not the most generous', () => {
    const e = { planKey: 'gold' as never, mode: 'active' as const };
    expect(resolve(e)).toEqual(PLANS.starter);
  });
});
