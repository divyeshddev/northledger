import type { MemberRole } from '../permissions';

/**
 * The one place plans and entitlements are defined (spec Part 21). Nothing else in the codebase decides what a plan allows;
 * callers ask `checkLimit` / `hasFeature` / `canWrite`. The server calls these; the browser may use them only to explain.
 *
 * PROVISIONAL: the limits below are placeholders for structure and tests. Pricing and tiers are a hypothesis to validate with real
 * contractors (spec Part 38), and no price lives here. `null` means unlimited. While the product is free, every workspace is on
 * the `free` plan, which is unlimited, so nothing is restricted by this file today.
 */
export const PLAN_KEYS = ['free', 'starter', 'professional', 'business', 'accountant'] as const;
export type PlanKey = (typeof PLAN_KEYS)[number];

export const LIMIT_KEYS = ['corporations', 'members', 'storageGb'] as const;
export type LimitKey = (typeof LIMIT_KEYS)[number];

export const FEATURE_KEYS = [
  'advancedReports',
  'mileage',
  'payrollHistory',
  'collaboration',
] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];

export interface PlanEntitlements {
  limits: Record<LimitKey, number | null>;
  features: Record<FeatureKey, boolean>;
}

const ALL_FEATURES: Record<FeatureKey, boolean> = {
  advancedReports: true,
  mileage: true,
  payrollHistory: true,
  collaboration: true,
};
const UNLIMITED: Record<LimitKey, number | null> = {
  corporations: null,
  members: null,
  storageGb: null,
};

export const PLANS: Record<PlanKey, PlanEntitlements> = {
  free: { limits: UNLIMITED, features: ALL_FEATURES },
  starter: {
    limits: { corporations: 1, members: 1, storageGb: 1 },
    features: {
      advancedReports: false,
      mileage: false,
      payrollHistory: false,
      collaboration: false,
    },
  },
  professional: {
    limits: { corporations: 1, members: 2, storageGb: 10 },
    features: { advancedReports: true, mileage: true, payrollHistory: true, collaboration: false },
  },
  business: {
    limits: { corporations: 5, members: 10, storageGb: 50 },
    features: ALL_FEATURES,
  },
  accountant: {
    limits: { corporations: null, members: null, storageGb: 100 },
    features: ALL_FEATURES,
  },
};

/** Subscription mode kept on `workspace_entitlements.mode`. A lapsed workspace is read-only: it can still read and export. */
export type EntitlementMode = 'free' | 'active' | 'lapsed';

export interface WorkspaceEntitlements {
  planKey: PlanKey;
  mode: EntitlementMode;
  /** Per-workspace overrides (negotiated limits, support grants). Untrusted JSON goes through `sanitizeOverrides` before use. */
  overrides?: EntitlementOverrides;
}

/** A limit override is a whole number of at least 0, or the explicit word 'unlimited'. A bare `null` is never "unlimited". */
export interface EntitlementOverrides {
  limits?: Partial<Record<LimitKey, number | 'unlimited'>>;
  features?: Partial<Record<FeatureKey, boolean>>;
}

/**
 * Overrides come from `workspace_entitlements.entitlements` (jsonb), which nothing validates. This keeps only well-formed
 * entries for known keys and drops everything else, so a stray `null`, a string or an unknown key can never widen a limit.
 */
export function sanitizeOverrides(raw: unknown): EntitlementOverrides {
  const out: EntitlementOverrides = {};
  if (typeof raw !== 'object' || raw === null) return out;
  if (Array.isArray(raw)) return out;
  const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
  const limits = own(raw, 'limits') ? (raw as { limits?: unknown }).limits : undefined;
  const features = own(raw, 'features') ? (raw as { features?: unknown }).features : undefined;
  if (typeof limits === 'object' && limits !== null && !Array.isArray(limits)) {
    for (const k of LIMIT_KEYS) {
      if (!own(limits, k)) continue;
      const v = (limits as Record<string, unknown>)[k];
      if (v === 'unlimited' || (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0)) {
        (out.limits ??= {})[k] = v;
      }
    }
  }
  if (typeof features === 'object' && features !== null && !Array.isArray(features)) {
    for (const k of FEATURE_KEYS) {
      if (!own(features, k)) continue;
      const v = (features as Record<string, unknown>)[k];
      if (typeof v === 'boolean') (out.features ??= {})[k] = v;
    }
  }
  return out;
}

export function isPlanKey(v: string): v is PlanKey {
  return (PLAN_KEYS as readonly string[]).includes(v);
}

/** The effective limits and features: the plan, then the workspace's overrides. An unknown plan key gets the strictest plan. */
export function resolve(e: WorkspaceEntitlements): PlanEntitlements {
  const base = PLANS[isPlanKey(e.planKey) ? e.planKey : 'starter'];
  const o = sanitizeOverrides(e.overrides);
  const limits = { ...base.limits };
  for (const k of LIMIT_KEYS) {
    const v = o.limits?.[k];
    if (v !== undefined) limits[k] = v === 'unlimited' ? null : v;
  }
  return { limits, features: { ...base.features, ...(o.features ?? {}) } };
}

/**
 * A lapsed subscription never holds data hostage: reading and exporting stay available; creating and changing do not.
 * Fails closed, like the database rule (`private.workspace_entitled`): only `free` and `active` can write, so an unknown or
 * missing mode cannot. Workspace status (suspended, closed) is a separate database rule this function does not see; the
 * database is the only enforcer of it.
 */
export function canWrite(e: WorkspaceEntitlements): boolean {
  return e.mode === 'free' || e.mode === 'active';
}
export function canExport(_e: WorkspaceEntitlements): boolean {
  return true;
}
export function hasFeature(e: WorkspaceEntitlements, feature: FeatureKey): boolean {
  return resolve(e).features[feature] === true;
}

/** Accountants are free seats and never count against the members limit (spec Part 21). Everyone else counts. */
export function countedSeats(roles: readonly MemberRole[]): number {
  return roles.filter((r) => r !== 'accountant').length;
}

export interface LimitCheck {
  allowed: boolean;
  limit: number | null;
  /** How many more can be added; null when unlimited. */
  remaining: number | null;
  reason: 'ok' | 'limit_reached' | 'read_only';
}
function assertCounts(used: number, adding: number): void {
  if (!Number.isInteger(used) || used < 0)
    throw new RangeError('used must be a whole number of at least 0');
  if (!Number.isInteger(adding) || adding < 1)
    throw new RangeError('adding must be a whole number of at least 1');
}
/** Whether `adding` more of `key` fits, given current usage. A workspace that cannot write cannot add anything. */
export function checkLimit(
  e: WorkspaceEntitlements,
  key: LimitKey,
  used: number,
  adding = 1,
): LimitCheck {
  assertCounts(used, adding);
  const limit = resolve(e).limits[key];
  const remaining = limit === null ? null : Math.max(0, limit - used);
  if (!canWrite(e)) return { allowed: false, limit, remaining, reason: 'read_only' };
  if (limit === null) return { allowed: true, limit, remaining: null, reason: 'ok' };
  return adding <= (remaining ?? 0)
    ? { allowed: true, limit, remaining, reason: 'ok' }
    : { allowed: false, limit, remaining, reason: 'limit_reached' };
}

/** Storage is measured in bytes; the plan limit is in gigabytes (1 GB = 1024^3 bytes here, to be confirmed against Stripe plan copy). */
const GB = 1024 ** 3;
export function checkStorage(
  e: WorkspaceEntitlements,
  usedBytes: number,
  addingBytes: number,
): LimitCheck {
  if (!Number.isSafeInteger(usedBytes) || usedBytes < 0)
    throw new RangeError('usedBytes must be a whole number of at least 0');
  if (!Number.isSafeInteger(addingBytes) || addingBytes < 1)
    throw new RangeError('addingBytes must be a whole number of at least 1');
  const limitGb = resolve(e).limits.storageGb;
  const limit = limitGb === null ? null : limitGb * GB;
  const remaining = limit === null ? null : Math.max(0, limit - usedBytes);
  // Both `limit` and `remaining` are in bytes here (unlike the plan's gigabytes), so they can be compared directly.
  if (!canWrite(e)) return { allowed: false, limit, remaining, reason: 'read_only' };
  if (limit === null) return { allowed: true, limit: null, remaining: null, reason: 'ok' };
  return addingBytes <= (remaining ?? 0)
    ? { allowed: true, limit, remaining, reason: 'ok' }
    : { allowed: false, limit, remaining, reason: 'limit_reached' };
}

/**
 * Whether one more member in `newRole` fits. A free-seat role (see `countedSeats`) always passes the seat limit, but still needs
 * a workspace that can write. OPEN OWNER DECISION: the spec says "accountants and bookkeepers" in one place and "accountant seats"
 * in another; only `accountant` is free here until the owner decides (docs/billing/BILLING.md). Because free seats are unlimited,
 * an owner could invite staff as `accountant` to avoid the limit: invitation rules for that role are not built yet.
 */
export function checkSeat(
  e: WorkspaceEntitlements,
  currentRoles: readonly MemberRole[],
  newRole: MemberRole,
): LimitCheck {
  if (!canWrite(e))
    return {
      allowed: false,
      limit: resolve(e).limits.members,
      remaining: null,
      reason: 'read_only',
    };
  if (countedSeats([newRole]) === 0)
    return { allowed: true, limit: resolve(e).limits.members, remaining: null, reason: 'ok' };
  return checkLimit(e, 'members', countedSeats(currentRoles), 1);
}
