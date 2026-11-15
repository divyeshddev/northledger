import { describe, expect, it } from 'vitest';
import { Money } from '../money';
import type { PostingLine } from '../accounting/rules';
import {
  buildDividendDeclare,
  buildDividendSettle,
  buildPayrollApprove,
  buildPayrollPay,
  buildPayrollRemittance,
  netPayMatches,
  payrollItemWarnings,
  payrollTotals,
  personalServicesAdvisory,
  remittanceWindow,
  shareholderLoanAdvisory,
  type DueRule,
  type PayrollItemInput,
} from './index';
import type { IsoDate } from '../dates';

const item = (over: Partial<PayrollItemInput> = {}): PayrollItemInput => ({
  employeeId: 'e1',
  grossWages: '5000.00',
  federalTax: '700.00',
  provincialTax: '300.00',
  cpp: '280.00',
  cpp2: '0.00',
  ei: '81.50',
  otherDeductions: '10.00',
  netPay: '3628.50',
  employerCpp: '280.00',
  employerEi: '114.10',
  employerBenefits: '50.00',
  ...over,
});
function sums(lines: PostingLine[]) {
  let dr = Money.zero();
  let cr = Money.zero();
  for (const l of lines) {
    if (l.debit) dr = dr.add(Money.parse(l.debit));
    if (l.credit) cr = cr.add(Money.parse(l.credit));
  }
  return { dr: dr.toString(), cr: cr.toString() };
}

describe('payroll run entry', () => {
  it('balances and separates CRA money from other liabilities', () => {
    const lines = buildPayrollApprove([item()]);
    const { dr, cr } = sums(lines);
    expect(dr).toBe(cr);
    expect(lines).toContainEqual({ systemKey: 'salaries', debit: '5000.00' });
    expect(lines).toContainEqual({ systemKey: 'payroll_deductions', credit: '1361.50' });
    expect(lines).toContainEqual({ systemKey: 'employer_contrib_payable', credit: '394.10' });
    expect(lines).toContainEqual({ systemKey: 'accrued_liabilities', credit: '60.00' });
    expect(lines).toContainEqual({ systemKey: 'net_pay_payable', credit: '3628.50' });
  });
  it('balances for several lines', () => {
    const items = [
      item(),
      item({
        employeeId: 'e2',
        grossWages: '1000.00',
        federalTax: '100.00',
        provincialTax: '0.00',
        cpp: '0.00',
        ei: '0.00',
        otherDeductions: '0.00',
        netPay: '900.00',
        employerCpp: '0.00',
        employerEi: '0.00',
        employerBenefits: '0.00',
      }),
    ];
    const { dr, cr } = sums(buildPayrollApprove(items));
    expect(dr).toBe(cr);
    expect(payrollTotals(items).totalPayrollCost).toBe('6444.10');
  });
  it('never puts a dividend or any non-payroll account in a payroll entry', () => {
    const keys = buildPayrollApprove([item()]).map((l) => l.systemKey);
    expect(
      keys.every((k) =>
        [
          'salaries',
          'employer_cpp',
          'employer_ei',
          'employer_benefits',
          'payroll_deductions',
          'employer_contrib_payable',
          'accrued_liabilities',
          'net_pay_payable',
        ].includes(k!),
      ),
    ).toBe(true);
  });
  it('detects an unbalanced line', () => {
    expect(netPayMatches(item())).toBe(true);
    expect(netPayMatches(item({ netPay: '3600.00' }))).toBe(false);
  });
  it('pays net by bank or by loan credit', () => {
    expect(
      sums(buildPayrollPay({ method: 'bank_account', bankAccountId: 'b', net: '10.00' })),
    ).toEqual({ dr: '10.00', cr: '10.00' });
    const loan = buildPayrollPay({
      method: 'shareholder_loan',
      net: '10.00',
      byShareholder: [
        { shareholderId: 's1', amount: '6.00' },
        { shareholderId: 's2', amount: '4.00' },
      ],
    });
    expect(sums(loan)).toEqual({ dr: '10.00', cr: '10.00' });
    expect(loan[1]).toMatchObject({ systemKey: 'shareholder_loan:s1', shareholderId: 's1' });
  });
  it('remits deductions and employer amounts from one bank line', () => {
    expect(
      sums(
        buildPayrollRemittance({ bankAccountId: 'b', deductions: '1361.50', employer: '394.10' }),
      ),
    ).toEqual({ dr: '1755.60', cr: '1755.60' });
  });
});

describe('sanity warnings', () => {
  const ref = {
    taxYear: 2026,
    cppMaxEmployee: '4230.45',
    eiMaxInsurable: '68900',
    eiEmployeeRatePercent: '1.63',
    eiEmployerMultiple: '1.4',
    verificationStatus: 'model_extracted' as const,
  };
  const base = {
    ytdBefore: { cpp: '0.00', ei: '0.00', gross: '0.00' },
    reference: ref,
    eiStatus: 'insurable' as const,
    isShareholder: false,
  };
  it('net pay mismatch blocks approval, nothing else does', () => {
    const w = payrollItemWarnings({ ...base, item: item({ netPay: '1.00' }) });
    expect(w.find((x) => x.code === 'net_mismatch')?.blocksApproval).toBe(true);
    expect(
      payrollItemWarnings({
        ...base,
        item: item(),
        ytdBefore: { cpp: '4200.00', ei: '0.00', gross: '0.00' },
      }).every((x) => !x.blocksApproval),
    ).toBe(true);
  });
  it('warns about CPP over the yearly maximum, labelled as an unverified reference', () => {
    const w = payrollItemWarnings({
      ...base,
      item: item(),
      ytdBefore: { cpp: '4200.00', ei: '0.00', gross: '0.00' },
    });
    expect(w.find((x) => x.code === 'cpp_over_max')?.message).toMatch(/unverified/);
  });
  it('does not assume EI either way for a shareholder', () => {
    const w = payrollItemWarnings({
      ...base,
      item: item(),
      eiStatus: 'unreviewed',
      isShareholder: true,
    });
    expect(w.map((x) => x.code)).toContain('ei_unreviewed');
    expect(
      payrollItemWarnings({
        ...base,
        item: item(),
        eiStatus: 'unreviewed',
        isShareholder: false,
      }).map((x) => x.code),
    ).not.toContain('ei_unreviewed');
    expect(
      payrollItemWarnings({ ...base, item: item(), eiStatus: 'not_insurable' }).map((x) => x.code),
    ).toContain('ei_not_insurable');
  });
  it('applies none of the CPP or EI reference checks to Quebec, and says so', () => {
    const w = payrollItemWarnings({
      ...base,
      item: item({ employerEi: '10.00', employerCpp: '1.00' }),
      province: 'QC',
      ytdBefore: { cpp: '4200.00', ei: '0.00', gross: '0.00' },
    });
    expect(w.map((x) => x.code)).toEqual(['quebec_not_checked']);
  });
  it('labels a reference-based warning with its year and whether a person verified it', () => {
    const w = payrollItemWarnings({ ...base, item: item({ employerEi: '10.00' }) });
    expect(w.find((x) => x.code === 'employer_ei_ratio')?.message).toMatch(
      /2026 reference figure, not verified by a person/,
    );
  });
  it('checks the employer EI ratio loosely', () => {
    expect(
      payrollItemWarnings({ ...base, item: item({ employerEi: '10.00' }) }).map((x) => x.code),
    ).toContain('employer_ei_ratio');
    expect(payrollItemWarnings({ ...base, item: item() }).map((x) => x.code)).not.toContain(
      'employer_ei_ratio',
    );
  });
});

describe('remittance due dates', () => {
  const rule = (o: Partial<DueRule>): DueRule => ({
    remitterType: 'regular',
    windowKind: 'month',
    fromDay: 1,
    toDay: 31,
    monthOffset: 1,
    dueDay: 15,
    verificationStatus: 'model_extracted',
    ...o,
  });
  const rules: DueRule[] = [
    rule({}),
    rule({ remitterType: 'quarterly', windowKind: 'quarter', verificationStatus: 'unverified' }),
    rule({
      remitterType: 'accelerated_1',
      windowKind: 'half_month',
      fromDay: 1,
      toDay: 15,
      monthOffset: 0,
      dueDay: 25,
    }),
    rule({
      remitterType: 'accelerated_1',
      windowKind: 'half_month',
      fromDay: 16,
      toDay: 31,
      monthOffset: 1,
      dueDay: 10,
    }),
  ];
  const d = (s: string) => s as IsoDate;
  it('regular: the 15th of the next month, including across a year end', () => {
    expect(remittanceWindow(d('2026-03-20'), 'regular', rules)).toMatchObject({
      windowStart: '2026-03-01',
      windowEnd: '2026-03-31',
      dueDate: '2026-04-15',
    });
    expect(remittanceWindow(d('2026-12-31'), 'regular', rules).dueDate).toBe('2027-01-15');
  });
  it('quarterly: the 15th after the quarter, flagged unverified', () => {
    const w = remittanceWindow(d('2026-02-10'), 'quarterly', rules);
    expect(w).toMatchObject({
      windowStart: '2026-01-01',
      windowEnd: '2026-03-31',
      dueDate: '2026-04-15',
    });
    expect(w.note).toMatch(/unverified/);
    expect(remittanceWindow(d('2026-11-30'), 'quarterly', rules).dueDate).toBe('2027-01-15');
  });
  it('accelerated 1: two windows a month', () => {
    expect(remittanceWindow(d('2026-03-10'), 'accelerated_1', rules)).toMatchObject({
      windowStart: '2026-03-01',
      windowEnd: '2026-03-15',
      dueDate: '2026-03-25',
    });
    expect(remittanceWindow(d('2026-03-20'), 'accelerated_1', rules)).toMatchObject({
      windowStart: '2026-03-16',
      windowEnd: '2026-03-31',
      dueDate: '2026-04-10',
    });
  });
  it('accelerated 2 is not calculated', () => {
    const w = remittanceWindow(d('2026-03-20'), 'accelerated_2', rules);
    expect(w.dueDate).toBeNull();
    expect(w.note).toMatch(/does not calculate/);
  });
  it('always asks the user to confirm the date', () => {
    expect(remittanceWindow(d('2026-03-20'), 'regular', rules).confirmDueDate).toBe(true);
  });
});

describe('dividends', () => {
  it('declare and settle by bank or loan balance and never touch an expense account', () => {
    const decl = buildDividendDeclare({ amount: '1000.00', shareholderId: 's1' });
    const bank = buildDividendSettle({
      amount: '1000.00',
      shareholderId: 's1',
      method: 'bank_account',
      bankAccountId: 'b1',
    });
    const loan = buildDividendSettle({
      amount: '1000.00',
      shareholderId: 's1',
      method: 'shareholder_loan',
    });
    for (const lines of [decl, bank, loan]) {
      expect(sums(lines).dr).toBe(sums(lines).cr);
      for (const l of lines)
        expect([
          'salaries',
          'employer_cpp',
          'employer_ei',
          'payroll_deductions',
          'net_pay_payable',
        ]).not.toContain(l.systemKey);
    }
    expect(decl.map((l) => l.systemKey)).toEqual(['dividends_declared', 'dividends_payable']);
    expect(loan[1]).toMatchObject({ systemKey: 'shareholder_loan:s1', credit: '1000.00' });
  });
});

describe('advisories', () => {
  it('personal services business: only on the simple facts, worded as a discussion', () => {
    const a = personalServicesAdvisory({
      clientsInvoiced12m: 1,
      invoices12m: 12,
      nonShareholderEmployees: 0,
    });
    expect(a?.title).toMatch(/discussing with your accountant/);
    expect(a?.body).toMatch(/not a finding/);
    expect(
      personalServicesAdvisory({
        clientsInvoiced12m: 2,
        invoices12m: 12,
        nonShareholderEmployees: 0,
      }),
    ).toBeNull();
    expect(
      personalServicesAdvisory({
        clientsInvoiced12m: 1,
        invoices12m: 12,
        nonShareholderEmployees: 1,
      }),
    ).toBeNull();
    expect(
      personalServicesAdvisory({
        clientsInvoiced12m: 0,
        invoices12m: 0,
        nonShareholderEmployees: 0,
      }),
    ).toBeNull();
  });
  it('shareholder loan advisory', () => {
    expect(shareholderLoanAdvisory([])).toBeNull();
    expect(shareholderLoanAdvisory([{ name: 'A', balance: '-10.00' }])?.body).toMatch(/accountant/);
  });
});
