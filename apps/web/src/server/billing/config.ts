import 'server-only';
import { PLANS, type PlanKey } from '@northledger/domain/billing';

/**
 * Stripe configuration, read from the environment only. Names are listed in .env.example; values are never in the repository.
 * A missing key means "billing is not configured" (503), never a crash and never a guess.
 */
export const PURCHASABLE_PLANS = ['starter', 'professional', 'business'] as const;
export type PurchasablePlan = (typeof PURCHASABLE_PLANS)[number];
export const INTERVALS = ['month', 'year'] as const;
export type BillingInterval = (typeof INTERVALS)[number];

const INTERVAL_ENV: Record<BillingInterval, string> = { month: 'MONTHLY', year: 'ANNUAL' };

export function priceEnvName(plan: PurchasablePlan, interval: BillingInterval): string {
  return `STRIPE_PRICE_${plan.toUpperCase()}_${INTERVAL_ENV[interval]}`;
}

export function priceIdFor(plan: PurchasablePlan, interval: BillingInterval): string | null {
  const v = process.env[priceEnvName(plan, interval)];
  return v && /^price_[A-Za-z0-9_]{1,120}$/.test(v) ? v : null;
}

/** Reverse lookup: which plan and interval a Stripe price id stands for. Null for a price we do not sell. */
export function planForPriceId(
  priceId: string,
): { plan: PurchasablePlan; interval: BillingInterval } | null {
  for (const plan of PURCHASABLE_PLANS)
    for (const interval of INTERVALS)
      if (priceIdFor(plan, interval) === priceId) return { plan, interval };
  return null;
}

export function stripeSecretKey(): string | null {
  const v = process.env.STRIPE_SECRET_KEY;
  return v && /^(sk|rk)_(test|live)_/.test(v) ? v : null;
}
export function stripeWebhookSecret(): string | null {
  const v = process.env.STRIPE_WEBHOOK_SECRET;
  return v && v.startsWith('whsec_') ? v : null;
}
/** Trial length for a new subscription, in days; 0 or unset means no trial. */
export function trialDays(): number {
  const n = Number(process.env.STRIPE_TRIAL_DAYS ?? '0');
  return Number.isInteger(n) && n >= 0 && n <= 90 ? n : 0;
}
export function appBaseUrl(): string | null {
  const v = process.env.APP_BASE_URL;
  return v && /^https?:\/\/[^\s/]+$/.test(v) ? v : null;
}

export function isPlanSold(plan: PlanKey): plan is PurchasablePlan {
  return (PURCHASABLE_PLANS as readonly string[]).includes(plan) && plan in PLANS;
}
