import { describe, expect, it } from 'vitest';
import {
  PLANS,
  canExport,
  canWrite,
  checkLimit,
  checkSeat,
  checkStorage,
  sanitizeOverrides,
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
  it('an unknown or missing mode cannot write (fails closed, like the database rule)', () => {
    expect(canWrite({ planKey: 'business', mode: 'weird' as never })).toBe(false);
    expect(canWrite({ planKey: 'business', mode: undefined as never })).toBe(false);
    expect(canWrite(ws('business', 'free'))).toBe(true);
    expect(canWrite(ws('business', 'active'))).toBe(true);
  });
  it('overrides from untrusted JSON can never widen a limit by accident', () => {
    const raw = {
      limits: { corporations: null, members: '3', storageGb: -5, bogus: 1 },
      features: { mileage: 'yes', bogus: true },
    };
    expect(sanitizeOverrides(raw)).toEqual({});
    const e = ws('starter', 'active', raw as never);
    expect(resolve(e)).toEqual(PLANS.starter);
    expect(sanitizeOverrides(null)).toEqual({});
    expect(sanitizeOverrides({ limits: { corporations: 'unlimited', members: 4 } })).toEqual({
      limits: { corporations: 'unlimited', members: 4 },
    });
    expect(
      resolve(ws('starter', 'active', { limits: { corporations: 'unlimited' } })).limits
        .corporations,
    ).toBeNull();
  });
  it('checkLimit refuses nonsense counts instead of allowing them', () => {
    const e = ws('starter');
    expect(() => checkLimit(e, 'corporations', -1)).toThrow(RangeError);
    expect(() => checkLimit(e, 'corporations', 0, 0)).toThrow(RangeError);
    expect(() => checkLimit(e, 'corporations', 0.5)).toThrow(RangeError);
    expect(() => checkLimit(e, 'corporations', 0, -3)).toThrow(RangeError);
  });
  it('storage is checked in bytes against the plan gigabytes', () => {
    const gb = 1024 ** 3;
    expect(checkStorage(ws('starter'), 0, gb).allowed).toBe(true);
    expect(checkStorage(ws('starter'), 1, gb).allowed).toBe(false);
    expect(checkStorage(ws('free', 'free'), 10 * gb, gb).allowed).toBe(true);
    expect(checkStorage(ws('business', 'lapsed'), 0, 1)).toMatchObject({
      allowed: false,
      reason: 'read_only',
    });
  });
  it('an accountant can always be added; the seat limit counts everyone else', () => {
    const e = ws('professional'); // 2 counted seats
    expect(checkSeat(e, ['owner', 'viewer'], 'accountant').allowed).toBe(true);
    expect(checkSeat(e, ['owner', 'viewer'], 'bookkeeper')).toMatchObject({
      allowed: false,
      reason: 'limit_reached',
    });
    expect(checkSeat(e, ['owner', 'accountant', 'accountant'], 'viewer').allowed).toBe(true);
    expect(checkSeat(ws('professional', 'lapsed'), ['owner'], 'accountant').allowed).toBe(false);
  });
  it('the sanitiser rejects arrays, non-finite and huge numbers, and inherited or prototype keys', () => {
    expect(sanitizeOverrides([])).toEqual({});
    expect(sanitizeOverrides({ limits: [1, 2] })).toEqual({});
    expect(sanitizeOverrides({ limits: { members: Number.NaN } })).toEqual({});
    expect(sanitizeOverrides({ limits: { members: Number.POSITIVE_INFINITY } })).toEqual({});
    expect(sanitizeOverrides({ limits: { members: 1e300 } })).toEqual({});
    expect(sanitizeOverrides(JSON.parse('{"limits":{"__proto__":{"members":999}}}'))).toEqual({});
    const inherited = Object.create({ limits: { members: 999 } });
    expect(sanitizeOverrides(inherited)).toEqual({});
    const inheritedKey = { limits: Object.create({ members: 999 }) };
    expect(sanitizeOverrides(inheritedKey)).toEqual({});
  });
  it('limit boundaries on a real plan', () => {
    expect(checkLimit(ws('starter'), 'corporations', 0, 2).allowed).toBe(false);
    expect(checkLimit(ws('business'), 'corporations', 4).allowed).toBe(true);
    expect(checkLimit(ws('business'), 'corporations', 5).allowed).toBe(false);
  });
  it('storage reports limit and remaining in the same unit (bytes)', () => {
    const gb = 1024 ** 3;
    const r = checkStorage(ws('starter'), gb - 10, 5);
    expect(r).toMatchObject({ allowed: true, limit: gb, remaining: 10 });
    expect(checkStorage(ws('starter', 'lapsed'), 0, 1)).toMatchObject({
      limit: gb,
      remaining: gb,
      reason: 'read_only',
    });
  });
});
