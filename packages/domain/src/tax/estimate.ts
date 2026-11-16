/**
 * The transparency block every estimate carries (CLAUDE.md §7, spec Part 14 and 23): jurisdiction, tax year, the rule versions
 * used, the date of the calculation, the assumptions, and the plain statement that it is an estimate. A screen that shows an
 * estimated figure shows this block with it; nothing here is advice and nothing has been approved by the CRA.
 */
export interface RuleVersionRef {
  /** What the rule is, for example "quick_method_rate". */
  rule: string;
  /** The identifier of the row in the reference table. */
  id: string | null;
  verificationStatus: 'verified' | 'model_extracted' | 'unverified';
  sourceUrl: string;
  verifiedAt: string | null;
  /** The date the rule version takes effect (inclusive). */
  effectiveFrom?: string | null;
}

export interface EstimateInfo {
  isEstimate: true;
  /** For example "Ontario (HST 13%)" or "Canada (GST/HST)". */
  jurisdiction: string;
  taxYear: number;
  ruleVersions: RuleVersionRef[];
  /** ISO timestamp of the calculation (server clock). */
  calculatedAt: string;
  assumptions: string[];
  /** True only after a named CPA has validated the calculation. Nothing is validated yet. */
  cpaValidated: false;
  statement: string;
}

export const ESTIMATE_STATEMENT =
  'This is an estimate for record keeping, not tax advice and not a CRA figure. Confirm it against your return and with a certified CPA before you rely on it.';

export function buildEstimate(i: {
  jurisdiction: string;
  taxYear: number;
  ruleVersions: RuleVersionRef[];
  calculatedAt: string;
  assumptions: string[];
}): EstimateInfo {
  const unverified = i.ruleVersions.some((r) => r.verificationStatus !== 'verified');
  return {
    isEstimate: true,
    jurisdiction: i.jurisdiction,
    taxYear: i.taxYear,
    ruleVersions: i.ruleVersions,
    calculatedAt: i.calculatedAt,
    assumptions: [
      ...i.assumptions,
      ...(unverified
        ? [
            'At least one rate or rule used here has not been confirmed by a person against the official source.',
          ]
        : []),
      'No CPA has validated this calculation.',
    ],
    cpaValidated: false,
    statement: ESTIMATE_STATEMENT,
  };
}
