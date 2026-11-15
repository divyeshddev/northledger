import { Money, RoundingPolicy } from '../money';

/**
 * The business-use split of an expense (ACCOUNTING-MODEL §3.2): the single rule. Only the business share reaches an expense (or
 * capital asset) account and the input tax credit; the personal share is handled by the paid-by treatment.
 *
 *   BUSINESS_TOTAL  HALF_UP_CENTS of total x business use / 100.
 *   PERSONAL        total - BUSINESS_TOTAL (so the parts always add up).
 *   ITC             HALF_UP_CENTS of tax x ITC eligible % x business use %, never more than the business total.
 *   EXPENSE         BUSINESS_TOTAL - ITC.
 * `itcPercent` already includes any restricted-credit rule (meals: from ref.expense_tax_rules; the caller supplies it).
 */
export interface ExpenseSplitInput {
  totalAmount: string;
  taxAmount: string;
  businessUsePercent: string;
  itcEligiblePercent: string;
  /** false when the corporation is not registered on the date, or Quick Method applies to an operating expense. */
  itcAllowed: boolean;
}
export interface ExpenseSplit {
  expenseAmount: string;
  itcAmount: string;
  personalAmount: string;
}

export function splitExpense(i: ExpenseSplitInput): ExpenseSplit {
  const total = Money.parse(i.totalAmount);
  const tax = Money.parse(i.taxAmount);
  const businessTotal = total
    .times(i.businessUsePercent)
    .dividedBy('100')
    .round(RoundingPolicy.HALF_UP_CENTS);
  const personal = total.sub(businessTotal);
  let itc = i.itcAllowed
    ? tax
        .times(i.itcEligiblePercent)
        .dividedBy('100')
        .times(i.businessUsePercent)
        .dividedBy('100')
        .round(RoundingPolicy.HALF_UP_CENTS)
    : Money.zero();
  if (itc.compare(businessTotal) > 0) itc = businessTotal;
  return {
    expenseAmount: businessTotal.sub(itc).toString(),
    itcAmount: itc.toString(),
    personalAmount: personal.toString(),
  };
}

/** Meals and entertainment: the ITC percentage is the lower of the user's value and the rule's (a label, never a ruling). */
export function restrictedItcPercent(userPercent: string, rulePercent: string | null): string {
  if (rulePercent === null) return userPercent;
  return Number(userPercent) > Number(rulePercent) ? rulePercent : userPercent;
}
