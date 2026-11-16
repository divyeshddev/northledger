import { Money } from '../money';
import { daysInMonth, fromYMD, lastDayOfMonth, toYMD, type IsoDate } from '../dates';
import type { PostingLine } from '../accounting/rules';

/**
 * Payroll RECORDKEEPING (spec 13.3, 13.4). Every amount is typed in by a person. Nothing here computes a withholding, a CPP or
 * EI figure, or a net pay: there is no payroll calculator in this phase and none is implied. The warnings compare what was
 * entered with itself and with reference figures; they are warnings, never corrections.
 */
export interface PayrollItemInput {
  employeeId: string;
  grossWages: string;
  federalTax: string;
  provincialTax: string;
  cpp: string;
  cpp2: string;
  ei: string;
  otherDeductions: string;
  netPay: string;
  employerCpp: string;
  employerEi: string;
  employerBenefits: string;
}

export const PAYROLL_CALCULATOR_URL =
  'https://www.canada.ca/en/revenue-agency/services/e-services/digital-services-businesses/payroll-deductions-online-calculator.html';

const m = (v: string) => Money.parse(v);

/** Gross less every employee deduction. The amount a net pay must equal for the run to post. */
export function expectedNetPay(i: PayrollItemInput): Money {
  return m(i.grossWages).sub(
    Money.sum([i.federalTax, i.provincialTax, i.cpp, i.cpp2, i.ei, i.otherDeductions].map(m)),
  );
}

export function netPayMatches(i: PayrollItemInput): boolean {
  return m(i.netPay).equals(expectedNetPay(i));
}

export interface PayrollTotals {
  gross: string;
  employeeDeductions: string;
  net: string;
  employerCost: string;
  totalPayrollCost: string;
  /** Owed to the CRA from this run: income tax, CPP, CPP2, EI (employee) and employer CPP and EI. */
  craSourceDeductions: string;
  craEmployer: string;
  /** Not CRA money: other deductions and employer benefits (accrued liabilities). */
  notCra: string;
}

export function payrollTotals(items: readonly PayrollItemInput[]): PayrollTotals {
  const s = (f: (i: PayrollItemInput) => Money) => Money.sum(items.map(f));
  const gross = s((i) => m(i.grossWages));
  const empDed = s((i) =>
    m(i.federalTax)
      .add(m(i.provincialTax))
      .add(m(i.cpp))
      .add(m(i.cpp2))
      .add(m(i.ei))
      .add(m(i.otherDeductions)),
  );
  const erCost = s((i) => m(i.employerCpp).add(m(i.employerEi)).add(m(i.employerBenefits)));
  return {
    gross: gross.toString(),
    employeeDeductions: empDed.toString(),
    net: s((i) => m(i.netPay)).toString(),
    employerCost: erCost.toString(),
    totalPayrollCost: gross.add(erCost).toString(),
    craSourceDeductions: s((i) =>
      m(i.federalTax).add(m(i.provincialTax)).add(m(i.cpp)).add(m(i.cpp2)).add(m(i.ei)),
    ).toString(),
    craEmployer: s((i) => m(i.employerCpp).add(m(i.employerEi))).toString(),
    notCra: s((i) => m(i.otherDeductions).add(m(i.employerBenefits))).toString(),
  };
}

/** R11a: gross wages and employer costs debited; every liability credited. Balanced by construction when net pay = gross - deductions. */
export function buildPayrollApprove(items: readonly PayrollItemInput[]): PostingLine[] {
  const t = payrollTotals(items);
  const out: PostingLine[] = [];
  const dr = (key: string, v: Money) =>
    v.isPositive() && out.push({ systemKey: key, debit: v.toString() });
  const cr = (key: string, v: Money) =>
    v.isPositive() && out.push({ systemKey: key, credit: v.toString() });
  dr('salaries', m(t.gross));
  dr('employer_cpp', Money.sum(items.map((i) => m(i.employerCpp))));
  dr('employer_ei', Money.sum(items.map((i) => m(i.employerEi))));
  dr('employer_benefits', Money.sum(items.map((i) => m(i.employerBenefits))));
  cr('payroll_deductions', m(t.craSourceDeductions));
  cr('employer_contrib_payable', m(t.craEmployer));
  cr('accrued_liabilities', m(t.notCra));
  cr('net_pay_payable', m(t.net));
  return out;
}

/** R11b: the net pay leaves net pay payable, by bank or by a credit to each shareholder's loan. */
export function buildPayrollPay(i: {
  method: 'bank_account' | 'shareholder_loan';
  bankAccountId?: string;
  net: string;
  byShareholder?: readonly { shareholderId: string; amount: string }[];
}): PostingLine[] {
  const out: PostingLine[] = [{ systemKey: 'net_pay_payable', debit: i.net }];
  if (i.method === 'bank_account')
    out.push({ systemKey: `bank:${i.bankAccountId}`, credit: i.net });
  else
    for (const s of i.byShareholder ?? [])
      out.push({
        systemKey: `shareholder_loan:${s.shareholderId}`,
        credit: s.amount,
        shareholderId: s.shareholderId,
      });
  return out;
}

/** R11c: remit what is owed to the CRA. Dr source deductions payable and employer contributions payable, Cr bank. */
export function buildPayrollRemittance(i: {
  bankAccountId: string;
  deductions: string;
  employer: string;
}): PostingLine[] {
  const out: PostingLine[] = [];
  if (m(i.deductions).isPositive())
    out.push({ systemKey: 'payroll_deductions', debit: i.deductions });
  if (m(i.employer).isPositive())
    out.push({ systemKey: 'employer_contrib_payable', debit: i.employer });
  out.push({
    systemKey: `bank:${i.bankAccountId}`,
    credit: m(i.deductions).add(m(i.employer)).toString(),
  });
  return out;
}

export interface PayrollReference {
  taxYear: number;
  cppMaxEmployee: string | null;
  eiMaxInsurable: string | null;
  eiEmployeeRatePercent: string | null;
  eiEmployerMultiple: string | null;
  verificationStatus: 'verified' | 'model_extracted' | 'unverified';
}

export interface YtdAmounts {
  cpp: string;
  ei: string;
  gross: string;
}

export interface PayrollWarning {
  code: string;
  message: string;
  /** Only `blocks_approval` stops the run: an unbalanced entry cannot be posted. */
  blocksApproval: boolean;
}

/** Sanity warnings for one line. YTD amounts are what is already approved or paid in the same payment year, this run excluded. */
export function payrollItemWarnings(i: {
  item: PayrollItemInput;
  ytdBefore: YtdAmounts;
  reference: PayrollReference | null;
  eiStatus: 'unreviewed' | 'insurable' | 'not_insurable' | 'no_profile';
  isShareholder: boolean;
  /** Province of employment. Quebec has its own plans (QPP, QPIP): the CPP and EI reference checks do not apply to it. */
  province?: string;
}): PayrollWarning[] {
  const w: PayrollWarning[] = [];
  const it = i.item;
  const quebec = i.province === 'QC';
  if (!netPayMatches(it)) {
    w.push({
      code: 'net_mismatch',
      blocksApproval: true,
      message: `Net pay is not gross pay less the deductions (expected ${expectedNetPay(it).toString()}). The run cannot be approved until they agree.`,
    });
  }
  if (m(it.ei).isPositive() || m(it.employerEi).isPositive()) {
    if (i.eiStatus === 'not_insurable')
      w.push({
        code: 'ei_not_insurable',
        blocksApproval: false,
        message:
          'EI is entered but this employee is marked not insurable on the payroll profile. Check one of them.',
      });
    if (i.eiStatus === 'unreviewed' && i.isShareholder)
      w.push({
        code: 'ei_unreviewed',
        blocksApproval: false,
        message:
          'EI is entered for a shareholder whose EI eligibility has not been reviewed. NorthLedger assumes nothing either way: ask your accountant.',
      });
  }
  if (
    m(it.ei).isZero() &&
    m(it.employerEi).isZero() &&
    i.eiStatus === 'insurable' &&
    m(it.grossWages).isPositive()
  )
    w.push({
      code: 'ei_missing',
      blocksApproval: false,
      message: 'No EI is entered but this employee is marked insurable.',
    });
  if (quebec) {
    w.push({
      code: 'quebec_not_checked',
      blocksApproval: false,
      message:
        'This employee works in Quebec, where payroll uses other plans (QPP, QPIP). The CPP and EI checks are not applied: confirm the amounts with your payroll provider or accountant.',
    });
  }
  const src = i.reference
    ? `${i.reference.taxYear} reference figure, ${i.reference.verificationStatus === 'verified' ? 'verified' : 'not verified by a person'}`
    : '';
  if (i.reference && !quebec) {
    const r = i.reference;
    if (r.cppMaxEmployee && m(i.ytdBefore.cpp).add(m(it.cpp)).compare(m(r.cppMaxEmployee)) > 0)
      w.push({
        code: 'cpp_over_max',
        blocksApproval: false,
        message: `Year-to-date CPP would be above the ${r.taxYear} employee maximum of ${r.cppMaxEmployee} (${r.verificationStatus === 'verified' ? 'verified' : 'unverified reference figure'}).`,
      });
    if (r.eiMaxInsurable && r.eiEmployeeRatePercent) {
      const eiMax = m(r.eiMaxInsurable)
        .times(r.eiEmployeeRatePercent)
        .dividedBy('100')
        .round('HALF_UP_CENTS');
      if (m(i.ytdBefore.ei).add(m(it.ei)).compare(eiMax) > 0)
        w.push({
          code: 'ei_over_max',
          blocksApproval: false,
          message: `Year-to-date EI would be above about ${eiMax.toString()}, the ${r.taxYear} maximum premium worked out from the reference figures (${r.verificationStatus === 'verified' ? 'verified' : 'unverified reference figure'}).`,
        });
    }
    if (r.eiEmployerMultiple && m(it.ei).isPositive()) {
      const expected = m(it.ei).times(r.eiEmployerMultiple).round('HALF_UP_CENTS');
      if (expected.sub(m(it.employerEi)).abs().compare(m('0.05')) > 0)
        w.push({
          code: 'employer_ei_ratio',
          blocksApproval: false,
          message: `Employer EI is usually ${r.eiEmployerMultiple} times the employee EI (about ${expected.toString()}). Check the amount (${src}).`,
        });
    }
  }
  if (
    !quebec &&
    m(it.employerCpp).sub(m(it.cpp)).abs().compare(m('0.05')) > 0 &&
    m(it.cpp).isPositive()
  )
    w.push({
      code: 'employer_cpp_ratio',
      blocksApproval: false,
      message:
        'Employer CPP normally equals the employee CPP (a rule of thumb, not a calculation). Check the amounts.',
    });
  return w;
}

export interface DueRule {
  remitterType: string;
  windowKind: 'month' | 'quarter' | 'half_month';
  fromDay: number;
  toDay: number;
  monthOffset: number;
  dueDay: number;
  verificationStatus: 'verified' | 'model_extracted' | 'unverified';
}

export interface RemittanceWindow {
  windowStart: IsoDate;
  windowEnd: IsoDate;
  dueDate: IsoDate | null;
  /** Always true: weekends and holidays are not applied. */
  confirmDueDate: boolean;
  note: string | null;
  verificationStatus: DueRule['verificationStatus'] | null;
}

function addMonthClamped(year: number, month: number, offset: number, day: number): IsoDate {
  const total = year * 12 + (month - 1) + offset;
  const y = Math.floor(total / 12);
  const mo = (total % 12) + 1;
  return fromYMD({ year: y, month: mo, day: Math.min(day, daysInMonth(y, mo)) });
}

/**
 * The remittance window a payment date falls in, and its due date from the versioned rule rows. Quarterly remitting and
 * accelerated 2 are handled honestly: quarterly uses its (unverified) rule; accelerated 2 has no rule, so no due date is given.
 */
export function remittanceWindow(
  payDate: IsoDate,
  remitterType: string,
  rules: readonly DueRule[],
): RemittanceWindow {
  const { year, month, day } = toYMD(payDate);
  const mine = rules.filter((r) => r.remitterType === remitterType);
  const first = mine[0];
  if (!first) {
    return {
      windowStart: fromYMD({ year, month, day: 1 }),
      windowEnd: lastDayOfMonth(year, month),
      dueDate: null,
      confirmDueDate: true,
      note: "NorthLedger does not calculate due dates for this remitter type. Check the CRA's schedule.",
      verificationStatus: null,
    };
  }
  let start: IsoDate;
  let end: IsoDate;
  let lastMonth = month;
  if (first.windowKind === 'quarter') {
    const qm = Math.floor((month - 1) / 3) * 3 + 1;
    start = fromYMD({ year, month: qm, day: 1 });
    end = lastDayOfMonth(year, qm + 2);
    lastMonth = qm + 2;
  } else if (first.windowKind === 'half_month') {
    const rule = mine.find((r) => day >= r.fromDay && day <= r.toDay) ?? first;
    start = fromYMD({ year, month, day: rule.fromDay });
    end =
      rule.toDay >= 28 ? lastDayOfMonth(year, month) : fromYMD({ year, month, day: rule.toDay });
  } else {
    start = fromYMD({ year, month, day: 1 });
    end = lastDayOfMonth(year, month);
  }
  const rule =
    first.windowKind === 'half_month'
      ? (mine.find((r) => day >= r.fromDay && day <= r.toDay) ?? first)
      : first;
  const due = addMonthClamped(year, lastMonth, rule.monthOffset, rule.dueDay);
  return {
    windowStart: start,
    windowEnd: end,
    dueDate: due,
    confirmDueDate: true,
    note:
      rule.verificationStatus === 'unverified'
        ? 'The rule behind this due date is unverified, including who may remit quarterly.'
        : null,
    verificationStatus: rule.verificationStatus,
  };
}
