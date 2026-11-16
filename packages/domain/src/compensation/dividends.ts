import type { PostingLine } from '../accounting/rules';

/**
 * Dividends (spec 13.5, 13.6): a distribution of profit. Never an expense, never payroll, never subject to CPP, EI or payroll
 * withholding. Declaring reduces retained earnings (through dividends declared, closed to retained earnings at year end) and
 * creates a dividend payable; settling pays it by bank or credits the shareholder's loan account. NorthLedger calculates no
 * gross-up, no dividend tax credit and no personal tax, and shows no salary-versus-dividend comparison.
 */
export function buildDividendDeclare(i: { amount: string; shareholderId: string }): PostingLine[] {
  return [
    { systemKey: 'dividends_declared', debit: i.amount, shareholderId: i.shareholderId },
    { systemKey: 'dividends_payable', credit: i.amount, shareholderId: i.shareholderId },
  ];
}

export function buildDividendSettle(i: {
  amount: string;
  shareholderId: string;
  method: 'bank_account' | 'shareholder_loan';
  bankAccountId?: string;
}): PostingLine[] {
  const credit: PostingLine =
    i.method === 'bank_account'
      ? { systemKey: `bank:${i.bankAccountId}`, credit: i.amount }
      : {
          systemKey: `shareholder_loan:${i.shareholderId}`,
          credit: i.amount,
          shareholderId: i.shareholderId,
        };
  return [
    { systemKey: 'dividends_payable', debit: i.amount, shareholderId: i.shareholderId },
    credit,
  ];
}

export const ELIGIBLE_DIVIDEND_NOTE =
  'An eligible dividend must be designated as eligible by the corporation, and there are conditions. NorthLedger records the type you choose and does not check that the designation is valid: confirm it with your accountant.';
