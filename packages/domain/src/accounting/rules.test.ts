import { describe, expect, it } from 'vitest';
import {
  buildBillPayment,
  buildCreditNoteIssue,
  buildExpensePost,
  buildInvoiceIssue,
  buildOpeningBalances,
  buildOtherIncome,
  buildRefund,
  buildWriteOff,
  buildPaymentReceive,
  buildShareholderLoanAction,
  buildTransfer,
  toWireLines,
} from './rules';
import { Money } from '../money';

const sum = (ls: { debit?: string; credit?: string }[], k: 'debit' | 'credit') =>
  Money.sum(ls.map((l) => Money.parse(l[k] ?? '0.00')));
const balanced = (ls: { debit?: string; credit?: string }[]) =>
  expect(sum(ls, 'debit').toString()).toBe(sum(ls, 'credit').toString());
const lines = [
  {
    revenueAccountId: 'rev1',
    taxCode: 'gst_hst',
    taxRate: '13',
    lineTotal: '1200.00',
    taxAmount: '156.00',
  },
  {
    revenueAccountId: 'rev1',
    taxCode: 'zero_rated',
    taxRate: '0',
    lineTotal: '50.00',
    taxAmount: '0.00',
  },
];

describe('posting rule builders (golden)', () => {
  it('R1 invoice: receivable = revenue + GST/HST collected, tax codes carry jurisdiction and rate', () => {
    const l = buildInvoiceIssue({ total: '1406.00', province: 'ON', lines });
    expect(l).toEqual([
      { systemKey: 'ar', debit: '1406.00' },
      { accountId: 'rev1', credit: '1200.00', taxCode: 'gst_hst:ON:13' },
      { accountId: 'rev1', credit: '50.00', taxCode: 'zero_rated' },
      { systemKey: 'gst_collected', credit: '156.00', taxCode: 'gst_hst:ON:13' },
    ]);
    balanced(l);
  });
  it('R4 credit note: applied part to receivable, the rest held as a customer credit', () => {
    const l = buildCreditNoteIssue({
      total: '113.00',
      appliedToInvoice: '40.00',
      province: 'ON',
      lines: [
        {
          revenueAccountId: 'r',
          taxCode: 'gst_hst',
          taxRate: '13',
          lineTotal: '100.00',
          taxAmount: '13.00',
        },
      ],
    });
    expect(l.slice(-2)).toEqual([
      { systemKey: 'ar', credit: '40.00' },
      { systemKey: 'customer_credits', credit: '73.00' },
    ]);
    balanced(l);
  });
  it('R3 payment: allocated to receivable, the remainder is an unapplied receipt, never revenue', () => {
    const l = buildPaymentReceive({ bankAccountId: 'b', amount: '1000.00', allocated: '856.00' });
    expect(l).toEqual([
      { systemKey: 'bank:b', debit: '1000.00' },
      { systemKey: 'ar', credit: '856.00' },
      { systemKey: 'unapplied_receipts', credit: '144.00' },
    ]);
    expect(buildPaymentReceive({ bankAccountId: 'b', amount: '5.00', allocated: '0.00' })).toEqual([
      { systemKey: 'bank:b', debit: '5.00' },
      { systemKey: 'unapplied_receipts', credit: '5.00' },
    ]);
  });
  const base = {
    taxCode: 'gst_hst',
    totalAmount: '113.00',
    classification: 'operating' as const,
    personalShareTreatment: 'charge_shareholder' as const,
    paidByBankAccountId: null,
    paidByShareholderId: null,
    chargedShareholderId: null,
    categoryAccountId: 'cat',
  };
  it('R6 corporate paid, fully business: tax credit is not an expense', () => {
    const l = buildExpensePost({
      ...base,
      expenseAmount: '100.00',
      itcAmount: '13.00',
      personalAmount: '0.00',
      paidByType: 'bank_account',
      paidByBankAccountId: 'b',
    });
    expect(l).toEqual([
      { accountId: 'cat', debit: '100.00', taxCode: 'gst_hst' },
      { systemKey: 'itc_receivable', debit: '13.00', taxCode: 'gst_hst' },
      { systemKey: 'bank:b', credit: '113.00' },
    ]);
  });
  it('R8b personal share: charged to the shareholder, or held for review; never an expense', () => {
    const p = {
      ...base,
      expenseAmount: '50.00',
      itcAmount: '6.50',
      personalAmount: '56.50',
      paidByType: 'bank_account' as const,
      paidByBankAccountId: 'b',
      chargedShareholderId: 's',
    };
    const a = buildExpensePost(p);
    expect(a).toContainEqual({
      systemKey: 'shareholder_loan:s',
      debit: '56.50',
      shareholderId: 's',
    });
    balanced(a);
    const b = buildExpensePost({ ...p, personalShareTreatment: 'corporation_bears_review' });
    expect(b).toContainEqual({ systemKey: 'benefit_review', debit: '56.50' });
    expect(() => buildExpensePost({ ...p, chargedShareholderId: null })).toThrow(RangeError);
  });
  it('R7 shareholder paid: the loan is credited with the business share only', () => {
    const l = buildExpensePost({
      ...base,
      expenseAmount: '50.00',
      itcAmount: '6.50',
      personalAmount: '56.50',
      paidByType: 'shareholder',
      paidByShareholderId: 's',
    });
    expect(l.at(-1)).toEqual({
      systemKey: 'shareholder_loan:s',
      credit: '56.50',
      shareholderId: 's',
    });
    balanced(l);
  });
  it('capital purchases go to the asset account; unpaid bills to payables', () => {
    const l = buildExpensePost({
      ...base,
      expenseAmount: '2000.00',
      itcAmount: '260.00',
      personalAmount: '0.00',
      totalAmount: '2260.00',
      classification: 'capital',
      paidByType: 'unpaid',
    });
    expect(l[0]).toEqual({ systemKey: 'capital_assets', debit: '2000.00', taxCode: 'gst_hst' });
    expect(l.at(-1)).toEqual({ systemKey: 'ap', credit: '2260.00' });
  });
  it('R6b, R16, R17, R9/R9b/R8', () => {
    expect(buildBillPayment({ bankAccountId: 'b', amount: '40.00' })).toEqual([
      { systemKey: 'ap', debit: '40.00' },
      { systemKey: 'bank:b', credit: '40.00' },
    ]);
    expect(buildTransfer({ fromAccountId: 'a', toAccountId: 'b', amount: '5.00' })).toEqual([
      { systemKey: 'bank:b', debit: '5.00' },
      { systemKey: 'bank:a', credit: '5.00' },
    ]);
    balanced(buildOtherIncome({ bankAccountId: 'b', amount: '20.00', taxAmount: '2.60' }));
    const put = buildShareholderLoanAction({
      action: 'put_in',
      shareholderId: 's',
      bankAccountId: 'b',
      amount: '9.00',
    });
    expect(put[1]).toMatchObject({ systemKey: 'shareholder_loan:s', credit: '9.00' });
    expect(
      buildShareholderLoanAction({
        action: 'personal_spend',
        shareholderId: 's',
        bankAccountId: 'b',
        amount: '9.00',
      })[0],
    ).toMatchObject({ debit: '9.00' });
  });
  it('R14 opening balances: the difference goes to opening balance equity; other lines are refused', () => {
    const l = buildOpeningBalances([
      { lineType: 'bank_balance', amount: '1000.00', bankAccountId: 'b' },
      { lineType: 'shareholder_loan_owed_to_shareholder', amount: '400.00', shareholderId: 's' },
    ]);
    expect(l.at(-1)).toEqual({ systemKey: 'opening_balance_equity', credit: '600.00' });
    balanced(l);
    expect(() => buildOpeningBalances([{ lineType: 'other_asset', amount: '1.00' }])).toThrow(
      RangeError,
    );
    expect(toWireLines([{ systemKey: 'ar', debit: '1.00' }])).toEqual([
      { system_key: 'ar', debit: '1.00' },
    ]);
  });
  it('R5 write-off: Dr bad debts, Cr receivable, balanced', () => {
    const l = buildWriteOff('250.00');
    expect(l).toEqual([
      { systemKey: 'bad_debt', debit: '250.00' },
      { systemKey: 'ar', credit: '250.00' },
    ]);
    balanced(l);
  });
  it('R3r / R4r refund: Dr unapplied receipts or customer credits, Cr the bank', () => {
    const r = buildRefund({ source: 'payment', bankAccountId: 'b', amount: '40.00' });
    expect(r).toEqual([
      { systemKey: 'unapplied_receipts', debit: '40.00' },
      { systemKey: 'bank:b', credit: '40.00' },
    ]);
    balanced(r);
    expect(buildRefund({ source: 'credit_note', bankAccountId: 'b', amount: '5.00' })[0]).toEqual({
      systemKey: 'customer_credits',
      debit: '5.00',
    });
  });
});
