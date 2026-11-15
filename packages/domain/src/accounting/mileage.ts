import { Money, RoundingPolicy } from '../money';
import type { PostingLine } from './rules';

/**
 * Per-kilometre allowance for business use of a personally owned vehicle (spec 12.4, 12.5; ACCOUNTING-MODEL R10).
 * The first `firstKmLimit` kilometres in the CALENDAR YEAR (per recipient) earn `rateFirst`, the rest `rateAfter`; `kmBefore` is what
 * the recipient was already reimbursed for earlier in the year. Rates are dollars per km from the effective-dated rate rule.
 * Rounding step ALLOWANCE: HALF_UP_CENTS of (km at the first rate x rate + km at the second rate x rate), rounded once.
 * Estimate only: the rule says whether this applies to the person, and a non-employee recipient needs accountant review.
 */
export interface MileageAllowanceInput {
  km: string;
  kmBefore: string;
  firstKmLimit: number;
  rateFirst: string;
  rateAfter: string;
}
export function mileageAllowance(i: MileageAllowanceInput): {
  amount: string;
  kmAtFirstRate: string;
  kmAtSecondRate: string;
} {
  const km = Money.parse(i.km);
  const before = Money.parse(i.kmBefore);
  const limitLeft = Money.parse(String(i.firstKmLimit)).sub(before);
  const first = limitLeft.isNegative() ? Money.zero() : limitLeft.compare(km) < 0 ? limitLeft : km;
  const second = km.sub(first);
  const amount = first
    .times(i.rateFirst)
    .add(second.times(i.rateAfter))
    .round(RoundingPolicy.HALF_UP_CENTS);
  return {
    amount: amount.toString(),
    kmAtFirstRate: first.toString(),
    kmAtSecondRate: second.toString(),
  };
}

/** R10: Dr vehicle allowance expense, Cr the shareholder loan. No ITC in the MVP (flagged for review). */
export function buildMileageAllowance(i: { amount: string; shareholderId: string }): PostingLine[] {
  return [
    { systemKey: 'vehicle_allowance', debit: i.amount },
    {
      systemKey: `shareholder_loan:${i.shareholderId}`,
      credit: i.amount,
      shareholderId: i.shareholderId,
    },
  ];
}
