import { Money } from '../money';

/**
 * Posting rule builders (ACCOUNTING-MODEL §3, R1 to R17): one pure function per rule, returning the balanced journal lines the
 * API passes to the `workflow.*` function. The database re-verifies every entry against the stored source rows (control
 * totals, registered verifiers) and refuses a mismatch, so a wrong builder cannot post. Accounts are named by `systemKey`
 * (`bank:<id>`, `shareholder_loan:<id>` are created by the workflow in the same transaction) or by `accountId`.
 */
export interface PostingLine {
  systemKey?: string;
  accountId?: string;
  debit?: string;
  credit?: string;
  taxCode?: string | null;
  shareholderId?: string;
}

export function ledgerTaxCode(taxCode: string, province: string | null, rate: string): string {
  return taxCode === 'gst_hst' ? `gst_hst:${province}:${Number(rate)}` : taxCode;
}

interface DocLine {
  revenueAccountId: string;
  taxCode: string;
  taxRate: string;
  lineTotal: string;
  taxAmount: string;
}

function revenueAndTaxGroups(lines: readonly DocLine[], province: string | null) {
  const rev = new Map<string, { accountId: string; code: string; amount: Money }>();
  const tax = new Map<string, Money>();
  for (const l of lines) {
    const code = ledgerTaxCode(l.taxCode, province, l.taxRate);
    const k = `${l.revenueAccountId}|${code}`;
    const r = rev.get(k) ?? { accountId: l.revenueAccountId, code, amount: Money.zero() };
    r.amount = r.amount.add(Money.parse(l.lineTotal));
    rev.set(k, r);
    const t = Money.parse(l.taxAmount);
    if (t.isPositive()) tax.set(code, (tax.get(code) ?? Money.zero()).add(t));
  }
  const byKey = <T>(m: Map<string, T>) =>
    [...m.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, v]) => v);
  return {
    revenue: byKey(rev).filter((r) => r.amount.isPositive()),
    tax: [...tax.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  };
}

/** R1: Dr receivable (total); Cr revenue per account and tax code (net); Cr GST/HST collected per tax code. */
export function buildInvoiceIssue(i: {
  total: string;
  province: string | null;
  lines: readonly DocLine[];
}): PostingLine[] {
  const g = revenueAndTaxGroups(i.lines, i.province);
  return [
    { systemKey: 'ar', debit: i.total },
    ...g.revenue.map((r) => ({
      accountId: r.accountId,
      credit: r.amount.toString(),
      taxCode: r.code,
    })),
    ...g.tax.map(([code, amt]) => ({
      systemKey: 'gst_collected',
      credit: amt.toString(),
      taxCode: code,
    })),
  ];
}

/** R4: Dr revenue and GST/HST collected; Cr receivable for the applied part; Cr customer credits for the rest. */
export function buildCreditNoteIssue(i: {
  total: string;
  appliedToInvoice: string;
  province: string | null;
  lines: readonly DocLine[];
}): PostingLine[] {
  const g = revenueAndTaxGroups(i.lines, i.province);
  const out: PostingLine[] = [
    ...g.revenue.map((r) => ({
      accountId: r.accountId,
      debit: r.amount.toString(),
      taxCode: r.code,
    })),
    ...g.tax.map(([code, amt]) => ({
      systemKey: 'gst_collected',
      debit: amt.toString(),
      taxCode: code,
    })),
  ];
  const applied = Money.parse(i.appliedToInvoice);
  const rest = Money.parse(i.total).sub(applied);
  if (applied.isPositive()) out.push({ systemKey: 'ar', credit: applied.toString() });
  if (rest.isPositive()) out.push({ systemKey: 'customer_credits', credit: rest.toString() });
  return out;
}

/** R3 receive: Dr bank (amount); Cr receivable for what was allocated; Cr unapplied receipts for the rest. */
export function buildPaymentReceive(i: {
  bankAccountId: string;
  amount: string;
  allocated: string;
}): PostingLine[] {
  const rest = Money.parse(i.amount).sub(Money.parse(i.allocated));
  return [
    { systemKey: `bank:${i.bankAccountId}`, debit: i.amount },
    ...(Money.parse(i.allocated).isPositive() ? [{ systemKey: 'ar', credit: i.allocated }] : []),
    ...(rest.isPositive() ? [{ systemKey: 'unapplied_receipts', credit: rest.toString() }] : []),
  ];
}

/** R3 later allocation: Dr unapplied receipts, Cr receivable. */
export function buildPaymentAllocation(amount: string): PostingLine[] {
  return [
    { systemKey: 'unapplied_receipts', debit: amount },
    { systemKey: 'ar', credit: amount },
  ];
}

/** R4 later application: Dr customer credits, Cr receivable. */
export function buildCreditApplication(amount: string): PostingLine[] {
  return [
    { systemKey: 'customer_credits', debit: amount },
    { systemKey: 'ar', credit: amount },
  ];
}

/** R5 write-off: Dr bad debts, Cr receivable. Always flagged for review; no GST/HST adjustment is computed (accountant matter). */
export function buildWriteOff(amount: string): PostingLine[] {
  return [
    { systemKey: 'bad_debt', debit: amount },
    { systemKey: 'ar', credit: amount },
  ];
}

/**
 * R3r / R4r refund of money that was never applied to an invoice: Dr unapplied receipts (a receipt) or customer credits
 * (a credit note), Cr the bank account the refund is paid from.
 */
export function buildRefund(i: {
  source: 'payment' | 'credit_note';
  bankAccountId: string;
  amount: string;
}): PostingLine[] {
  return [
    {
      systemKey: i.source === 'payment' ? 'unapplied_receipts' : 'customer_credits',
      debit: i.amount,
    },
    { systemKey: `bank:${i.bankAccountId}`, credit: i.amount },
  ];
}

export interface ExpensePosting {
  taxCode: string;
  expenseAmount: string;
  itcAmount: string;
  personalAmount: string;
  totalAmount: string;
  classification: 'operating' | 'capital';
  personalShareTreatment: 'charge_shareholder' | 'corporation_bears_review';
  paidByType: 'bank_account' | 'shareholder' | 'unpaid';
  paidByBankAccountId: string | null;
  paidByShareholderId: string | null;
  chargedShareholderId: string | null;
  /** The category's expense account (ignored for a capital purchase). */
  categoryAccountId: string;
}

/**
 * R6, R7, R8b (ACCOUNTING-MODEL §3.2): only the business share reaches the expense (or capital asset) and the ITC; the personal
 * share follows the stored treatment; a shareholder-paid expense credits the loan with the business share only.
 */
export function buildExpensePost(e: ExpensePosting): PostingLine[] {
  const tax = e.taxCode === 'gst_hst' ? 'gst_hst' : null;
  const out: PostingLine[] = [];
  if (Money.parse(e.expenseAmount).isPositive())
    out.push(
      e.classification === 'capital'
        ? { systemKey: 'capital_assets', debit: e.expenseAmount, taxCode: tax }
        : { accountId: e.categoryAccountId, debit: e.expenseAmount, taxCode: tax },
    );
  if (Money.parse(e.itcAmount).isPositive())
    out.push({ systemKey: 'itc_receivable', debit: e.itcAmount, taxCode: tax });
  if (e.paidByType !== 'shareholder' && Money.parse(e.personalAmount).isPositive()) {
    if (e.personalShareTreatment === 'charge_shareholder') {
      if (!e.chargedShareholderId)
        throw new RangeError('Choose the shareholder to charge for the personal share.');
      out.push({
        systemKey: `shareholder_loan:${e.chargedShareholderId}`,
        debit: e.personalAmount,
        shareholderId: e.chargedShareholderId,
      });
    } else out.push({ systemKey: 'benefit_review', debit: e.personalAmount });
  }
  if (e.paidByType === 'bank_account')
    out.push({ systemKey: `bank:${e.paidByBankAccountId}`, credit: e.totalAmount });
  else if (e.paidByType === 'unpaid') out.push({ systemKey: 'ap', credit: e.totalAmount });
  else
    out.push({
      systemKey: `shareholder_loan:${e.paidByShareholderId}`,
      credit: Money.parse(e.expenseAmount).add(Money.parse(e.itcAmount)).toString(),
      shareholderId: e.paidByShareholderId!,
    });
  return out;
}

/** R6b: Dr payables, Cr the account paid from. */
export function buildBillPayment(i: { bankAccountId: string; amount: string }): PostingLine[] {
  return [
    { systemKey: 'ap', debit: i.amount },
    { systemKey: `bank:${i.bankAccountId}`, credit: i.amount },
  ];
}

/** R17: Dr bank (amount + tax); Cr other income; Cr GST/HST collected when taxable. */
export function buildOtherIncome(i: {
  bankAccountId: string;
  amount: string;
  taxAmount: string;
}): PostingLine[] {
  const tax = Money.parse(i.taxAmount);
  return [
    { systemKey: `bank:${i.bankAccountId}`, debit: Money.parse(i.amount).add(tax).toString() },
    { systemKey: 'other_income', credit: i.amount },
    ...(tax.isPositive()
      ? [{ systemKey: 'gst_collected', credit: tax.toString(), taxCode: 'gst_hst' }]
      : []),
  ];
}

/** R16: Dr destination, Cr source. Never income or expense. */
export function buildTransfer(i: {
  fromAccountId: string;
  toAccountId: string;
  amount: string;
}): PostingLine[] {
  return [
    { systemKey: `bank:${i.toAccountId}`, debit: i.amount },
    { systemKey: `bank:${i.fromAccountId}`, credit: i.amount },
  ];
}

/** R9 put in: Dr bank, Cr loan. R9b took out and R8 personal spend: Dr loan, Cr bank. */
export function buildShareholderLoanAction(i: {
  action: 'put_in' | 'took_out' | 'personal_spend';
  shareholderId: string;
  bankAccountId: string;
  amount: string;
}): PostingLine[] {
  const bank = `bank:${i.bankAccountId}`;
  const loan = `shareholder_loan:${i.shareholderId}`;
  return i.action === 'put_in'
    ? [
        { systemKey: bank, debit: i.amount },
        { systemKey: loan, credit: i.amount, shareholderId: i.shareholderId },
      ]
    : [
        { systemKey: loan, debit: i.amount, shareholderId: i.shareholderId },
        { systemKey: bank, credit: i.amount },
      ];
}

export type OpeningLineType =
  | 'bank_balance'
  | 'card_balance_owing'
  | 'receivables'
  | 'gst_hst_payable'
  | 'gst_hst_receivable'
  | 'shareholder_loan_owed_to_shareholder'
  | 'shareholder_loan_owed_by_shareholder'
  | 'other_asset'
  | 'other_liability';

/** R14: one entry per set; the difference goes to opening balance equity. Other assets and liabilities need an accountant's entry. */
export function buildOpeningBalances(
  lines: readonly {
    lineType: OpeningLineType;
    amount: string;
    bankAccountId?: string | null;
    shareholderId?: string | null;
  }[],
): PostingLine[] {
  let dr = Money.zero();
  let cr = Money.zero();
  const out: PostingLine[] = [];
  for (const l of lines) {
    const a = Money.parse(l.amount);
    if (!a.isPositive()) continue;
    const debit = (line: PostingLine) => {
      out.push({ ...line, debit: l.amount });
      dr = dr.add(a);
    };
    const credit = (line: PostingLine) => {
      out.push({ ...line, credit: l.amount });
      cr = cr.add(a);
    };
    switch (l.lineType) {
      case 'bank_balance':
        debit({ systemKey: `bank:${l.bankAccountId}` });
        break;
      case 'card_balance_owing':
        credit({ systemKey: `bank:${l.bankAccountId}` });
        break;
      case 'receivables':
        debit({ systemKey: 'ar' });
        break;
      case 'gst_hst_receivable':
        debit({ systemKey: 'itc_receivable' });
        break;
      case 'gst_hst_payable':
        credit({ systemKey: 'gst_net_payable' });
        break;
      case 'shareholder_loan_owed_to_shareholder':
        credit({
          systemKey: `shareholder_loan:${l.shareholderId}`,
          shareholderId: l.shareholderId!,
        });
        break;
      case 'shareholder_loan_owed_by_shareholder':
        debit({
          systemKey: `shareholder_loan:${l.shareholderId}`,
          shareholderId: l.shareholderId!,
        });
        break;
      default:
        throw new RangeError(
          'Other assets and liabilities cannot be posted from here. Ask your accountant to enter them as an adjusting entry.',
        );
    }
  }
  if (out.length === 0) throw new RangeError('There are no opening balances to post.');
  const diff = dr.sub(cr);
  if (diff.isZero())
    throw new RangeError('The opening balances net to zero, so there is nothing to post.');
  out.push(
    diff.isPositive()
      ? { systemKey: 'opening_balance_equity', credit: diff.toString() }
      : { systemKey: 'opening_balance_equity', debit: diff.abs().toString() },
  );
  return out;
}

/** The wire form the workflow functions accept (snake_case keys, undefined dropped). */
export function toWireLines(lines: readonly PostingLine[]) {
  return lines.map((l) => ({
    ...(l.systemKey ? { system_key: l.systemKey } : {}),
    ...(l.accountId ? { account_id: l.accountId } : {}),
    ...(l.debit ? { debit: l.debit } : {}),
    ...(l.credit ? { credit: l.credit } : {}),
    ...(l.taxCode ? { tax_code: l.taxCode } : {}),
    ...(l.shareholderId ? { shareholder_id: l.shareholderId } : {}),
  }));
}
