/** One account's figures for a reporting window, as returned by `workflow.report_balances`. All amounts are decimal strings. */
export type AccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';

export interface BalanceRow {
  accountId: string;
  code: string;
  name: string;
  accountType: AccountType;
  isContra: boolean;
  gifiCode: string | null;
  systemKey: string | null;
  /** debit - credit of every line dated before the window. */
  openingNet: string;
  /** Debits and credits dated inside the window (every entry kind). */
  debit: string;
  credit: string;
  /** debit - credit inside the window, closing entries excluded: the profit-and-loss movement. */
  plNet: string;
  /** debit - credit of every line dated up to and including the end of the window. */
  closingNet: string;
}

export interface ReportContext {
  corporationName: string;
  from: string;
  to: string;
  basis: 'accrual';
  currency: 'CAD';
  generatedAt: string;
}

export const REPORT_NOTES = [
  'Accrual basis. Figures come from the posted general ledger; reversals and adjustments are included, draft items are not.',
  'A recordkeeping report, not a tax return, a financial statement audited by an accountant, or advice.',
] as const;
