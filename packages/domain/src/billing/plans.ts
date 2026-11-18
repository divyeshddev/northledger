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
  /** Per-workspace overrides (support grants, negotiated limits). Only keys present here replace the plan's value. */
  overrides?: {
    limits?: Partial<Record<LimitKey, number | null>>;
    features?: Partial<Record<FeatureKey, boolean>>;
  };
}

export function isPlanKey(v: string): v is PlanKey {
  return (PLAN_KEYS as readonly string[]).includes(v);
}

/** The effective limits and features: the plan, then the workspace's overrides. An unknown plan key gets the strictest plan. */
export function resolve(e: WorkspaceEntitlements): PlanEntitlements {
  const base = PLANS[isPlanKey(e.planKey) ? e.planKey : 'starter'];
  return {
    limits: { ...base.limits, ...(e.overrides?.limits ?? {}) },
    features: { ...base.features, ...(e.overrides?.features ?? {}) },
  };
}

/** A lapsed subscription never holds data hostage: reading and exporting stay available; creating and changing do not. */
export function canWrite(e: WorkspaceEntitlements): boolean {
  return e.mode !== 'lapsed';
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
/** Whether `adding` more of `key` fits, given current usage. A lapsed workspace cannot add anything. */
export function checkLimit(
  e: WorkspaceEntitlements,
  key: LimitKey,
  used: number,
  adding = 1,
): LimitCheck {
  const limit = resolve(e).limits[key];
  if (!canWrite(e))
    return {
      allowed: false,
      limit,
      remaining: limit === null ? null : Math.max(0, limit - used),
      reason: 'read_only',
    };
  if (limit === null) return { allowed: true, limit, remaining: null, reason: 'ok' };
  const remaining = Math.max(0, limit - used);
  return adding <= remaining
    ? { allowed: true, limit, remaining, reason: 'ok' }
    : { allowed: false, limit, remaining, reason: 'limit_reached' };
}
