import { describe, expect, it } from 'vitest';
import { parseIsoDate } from '../dates';
import {
  allowedBillingModels,
  billableSplit,
  billsFromTime,
  buildWeekGrid,
  canTransitionContract,
  classTotals,
  isArchiveMove,
  nextRecurringDate,
  normalizeTags,
  onboardingProgress,
  overbookedDays,
  ownershipAdvisories,
  quantityProblem,
  renewalReminderDate,
  requiredRateField,
  sumQuantity,
  timeUnitFor,
  totalsByContract,
  totalsByUnit,
  validateContractTerms,
  weekDates,
  weekStartFor,
  type ContractTermsInput,
  type Holding,
  type TimeEntryLike,
} from './index';

const d = parseIsoDate;
const entry = (
  id: string,
  contractId: string,
  date: string,
  quantity: string,
  over: Partial<TimeEntryLike> = {},
): TimeEntryLike => ({ id, contractId, date, quantity, unit: 'hours', billable: true, ...over });

describe('contract billing rules', () => {
  const base: ContractTermsInput = {
    contractType: 'hourly',
    billingModel: 'time_hours',
    hourlyRate: '150.00',
  };

  it('maps each type to the billing models it may use; custom may use any', () => {
    expect(allowedBillingModels('hourly')).toEqual(['time_hours']);
    expect(allowedBillingModels('daily')).toEqual(['time_days']);
    expect(allowedBillingModels('retainer')).toEqual(['recurring']);
    expect(allowedBillingModels('custom')).toHaveLength(6);
  });

  it('requires the rate implied by the model and refuses the others', () => {
    expect(validateContractTerms(base)).toEqual([]);
    expect(validateContractTerms({ ...base, hourlyRate: null }).map((i) => i.field)).toEqual([
      'hourlyRate',
    ]);
    expect(validateContractTerms({ ...base, fixedAmount: '10.00' }).map((i) => i.field)).toEqual([
      'fixedAmount',
    ]);
    expect(
      validateContractTerms({
        contractType: 'fixed',
        billingModel: 'fixed',
        fixedAmount: '9000.00',
      }),
    ).toEqual([]);
    expect(requiredRateField('milestone')).toBeNull();
    expect(
      validateContractTerms({
        contractType: 'milestone',
        billingModel: 'milestone',
        fixedAmount: '500.00',
      }),
    ).toEqual([]);
  });

  it('refuses a type and model that disagree', () => {
    const issues = validateContractTerms({
      contractType: 'fixed',
      billingModel: 'time_hours',
      hourlyRate: '1.00',
    });
    expect(issues.map((i) => i.field)).toContain('billingModel');
  });

  it('checks dates, custom recurrence and renewal reminders', () => {
    expect(
      validateContractTerms({ ...base, startDate: '2026-05-01', endDate: '2026-04-01' })[0]!.field,
    ).toBe('endDate');
    expect(validateContractTerms({ ...base, recurringCadence: 'custom' })[0]!.field).toBe(
      'recurringIntervalDays',
    );
    expect(validateContractTerms({ ...base, recurringIntervalDays: 10 })[0]!.field).toBe(
      'recurringIntervalDays',
    );
    expect(validateContractTerms({ ...base, recurringNextDate: '2026-06-01' })[0]!.field).toBe(
      'recurringNextDate',
    );
    expect(validateContractTerms({ ...base, renewalReminderDays: 30 })[0]!.field).toBe(
      'renewalReminderDays',
    );
    expect(
      validateContractTerms({ ...base, endDate: '2027-01-01', renewalReminderDays: 30 }),
    ).toEqual([]);
  });

  it('knows which models bill from time and which unit they take', () => {
    expect(billsFromTime('time_hours')).toBe(true);
    expect(billsFromTime('fixed')).toBe(false);
    expect(timeUnitFor('time_days')).toBe('days');
    expect(timeUnitFor('manual')).toBeNull();
  });

  it('computes the next recurring date and the renewal reminder date', () => {
    expect(nextRecurringDate(d('2026-01-31'), 'monthly')).toBe('2026-02-28');
    expect(nextRecurringDate(d('2026-01-01'), 'weekly')).toBe('2026-01-08');
    expect(nextRecurringDate(d('2026-01-01'), 'biweekly')).toBe('2026-01-15');
    expect(nextRecurringDate(d('2026-01-01'), 'quarterly')).toBe('2026-04-01');
    expect(nextRecurringDate(d('2026-01-01'), 'custom', 10)).toBe('2026-01-11');
    expect(() => nextRecurringDate(d('2026-01-01'), 'custom')).toThrow();
    expect(renewalReminderDate(d('2026-12-31'), 30)).toBe('2026-12-01');
    expect(renewalReminderDate(null, 30)).toBeNull();
    expect(renewalReminderDate(d('2026-12-31'), null)).toBeNull();
  });

  it('allows the documented status moves and identifies archive moves', () => {
    expect(canTransitionContract('draft', 'active')).toBe(true);
    expect(canTransitionContract('completed', 'draft')).toBe(false);
    expect(canTransitionContract('active', 'archived')).toBe(true);
    expect(isArchiveMove('active', 'archived')).toBe(true);
    expect(isArchiveMove('archived', 'active')).toBe(true);
    expect(isArchiveMove('active', 'on_hold')).toBe(false);
  });
});

describe('time totals', () => {
  it('sums decimals exactly (0.1 + 0.2 is 0.30, not a float)', () => {
    expect(
      sumQuantity([
        { quantity: '0.10', unit: 'hours' },
        { quantity: '0.20', unit: 'hours' },
      ]),
    ).toBe('0.30');
    expect(sumQuantity([])).toBe('0.00');
    expect(
      sumQuantity(Array.from({ length: 10 }, () => ({ quantity: '0.10', unit: 'hours' as const }))),
    ).toBe('1.00');
  });

  it('never adds hours to days', () => {
    expect(() =>
      sumQuantity([
        { quantity: '1', unit: 'hours' },
        { quantity: '1', unit: 'days' },
      ]),
    ).toThrow();
    const t = totalsByUnit([
      entry('1', 'a', '2026-11-02', '7.50'),
      entry('2', 'b', '2026-11-02', '1', { unit: 'days' }),
    ]);
    expect(t).toEqual({ hours: '7.50', days: '1.00' });
  });

  it('splits billable from non-billable and groups by contract', () => {
    const list = [
      entry('1', 'a', '2026-11-02', '7.5'),
      entry('2', 'a', '2026-11-03', '2', { billable: false }),
      entry('3', 'b', '2026-11-03', '1.25'),
    ];
    const s = billableSplit(list);
    expect(s.billable.hours).toBe('8.75');
    expect(s.nonBillable.hours).toBe('2.00');
    expect(totalsByContract(list).get('a')!.hours).toBe('9.50');
  });

  it('finds the week and its seven days (Monday start, Sunday start, month and year boundaries)', () => {
    expect(weekStartFor(d('2026-11-14'))).toBe('2026-11-09'); // a Saturday
    expect(weekStartFor(d('2026-11-09'))).toBe('2026-11-09'); // already Monday
    expect(weekStartFor(d('2026-11-15'))).toBe('2026-11-09'); // Sunday belongs to the week before
    expect(weekStartFor(d('2026-11-15'), 0)).toBe('2026-11-15');
    expect(weekDates(d('2026-12-28'))).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);
  });

  it('builds the weekly grid: one row per contract and unit, one cell per day, editable only when it holds one entry', () => {
    const list = [
      entry('1', 'a', '2026-11-09', '4'),
      entry('2', 'a', '2026-11-09', '3.5'),
      entry('3', 'a', '2026-11-10', '8'),
      entry('4', 'b', '2026-11-12', '1', { unit: 'days' }),
      entry('5', 'a', '2026-11-16', '8'), // next week: ignored
    ];
    const g = buildWeekGrid(list, d('2026-11-09'), [{ contractId: 'c', unit: 'hours' }]);
    expect(g.rows.map((r) => `${r.contractId}:${r.unit}`).sort()).toEqual([
      'a:hours',
      'b:days',
      'c:hours',
    ]);
    const a = g.rows.find((r) => r.contractId === 'a')!;
    expect(a.cells[0]).toMatchObject({
      total: '7.50',
      editableEntryId: null,
      entryIds: ['1', '2'],
    });
    expect(a.cells[1]).toMatchObject({ total: '8.00', editableEntryId: '3' });
    expect(a.cells[2]).toMatchObject({ total: '0.00', editableEntryId: null, entryIds: [] });
    expect(a.rowTotal).toBe('15.50');
    expect(g.weekTotals).toEqual({ hours: '15.50', days: '1.00' });
    expect(g.dayTotals[0]).toEqual({ hours: '7.50', days: '0.00' });
    expect(g.rows.find((r) => r.contractId === 'c')!.rowTotal).toBe('0.00');
  });

  it('flags days with more than 24 hours across contracts', () => {
    const list = [
      entry('1', 'a', '2026-11-02', '14'),
      entry('2', 'b', '2026-11-02', '10.5'),
      entry('3', 'a', '2026-11-03', '24'),
    ];
    expect(overbookedDays(list)).toEqual(['2026-11-02']);
  });

  it('validates one entry like the database does', () => {
    expect(quantityProblem('7.5', 'hours')).toBeNull();
    expect(quantityProblem('24', 'hours')).toBeNull();
    expect(quantityProblem('24.01', 'hours')).not.toBeNull();
    expect(quantityProblem('0', 'hours')).not.toBeNull();
    expect(quantityProblem('1', 'days')).toBeNull();
    expect(quantityProblem('1.5', 'days')).not.toBeNull();
    expect(quantityProblem('1.234', 'hours')).not.toBeNull();
    expect(quantityProblem('abc', 'hours')).not.toBeNull();
    expect(quantityProblem('-1', 'hours')).not.toBeNull();
  });
});

describe('shareholdings', () => {
  const h = (
    shareholderId: string,
    shareClass: string,
    percentage: string,
    from: string,
    to: string | null = null,
  ): Holding => ({
    shareholderId,
    shareClass,
    isVoting: true,
    percentage,
    effectiveFrom: from,
    effectiveTo: to,
  });
  const holdings = [
    h('1', 'Class A', '60', '2026-01-01', '2026-06-30'),
    h('1', 'Class A', '75', '2026-07-01'),
    h('2', 'Class A', '25', '2026-01-01'),
    h('2', 'class a', '5.5', '2026-01-01'),
  ];

  it('uses the holdings in force on the date (inclusive ends)', () => {
    expect(classTotals(holdings, d('2026-06-30'))).toEqual([
      { shareClass: 'Class A', isVoting: true, total: '90.5000' },
    ]);
    expect(classTotals(holdings, d('2026-07-01'))).toEqual([
      { shareClass: 'Class A', isVoting: true, total: '105.5000' },
    ]);
    expect(classTotals(holdings, d('2025-12-31'))).toEqual([]);
  });

  it('reports classes that do not add up to 100% as information, and nothing when they do', () => {
    expect(ownershipAdvisories(holdings, d('2026-06-30'))[0]!.message).toContain('90.50%');
    const whole = [
      h('1', 'Common', '33.3333', '2026-01-01'),
      h('2', 'Common', '66.6667', '2026-01-01'),
    ];
    expect(ownershipAdvisories(whole, d('2026-02-01'))).toEqual([]);
    expect(ownershipAdvisories([], d('2026-02-01'))).toEqual([]);
  });
});

describe('onboarding progress', () => {
  const none = {
    hasProfileDetails: false,
    hasShareholders: false,
    hasGstRecord: false,
    hasBankAccounts: false,
    hasClient: false,
    hasContract: false,
    hasOpeningBalances: false,
  };
  it('starts with everything open and points at the first step', () => {
    const p = onboardingProgress({}, none);
    expect(p.doneCount).toBe(0);
    expect(p.total).toBe(7);
    expect(p.nextKey).toBe('profile');
    expect(p.complete).toBe(false);
  });
  it('counts data that exists, marked steps and skipped steps; skipped steps are not open', () => {
    const p = onboardingProgress(
      {
        profile: 'done',
        shareholders: 'skipped',
        tax: 'skipped',
        banks: 'skipped',
        first_contract: 'skipped',
        opening_balances: 'skipped',
      },
      { ...none, hasClient: true },
    );
    expect(p.steps.find((s) => s.key === 'first_client')!.status).toBe('done');
    expect(p.steps.find((s) => s.key === 'shareholders')!.status).toBe('skipped');
    expect(p.doneCount).toBe(2);
    expect(p.complete).toBe(true);
    expect(p.nextKey).toBeNull();
  });
  it('existing data wins over a "skipped" mark, and unknown marks are ignored', () => {
    const p = onboardingProgress(
      { banks: 'skipped', tax: 'bogus' },
      { ...none, hasBankAccounts: true },
    );
    expect(p.steps.find((s) => s.key === 'banks')!.status).toBe('done');
    expect(p.steps.find((s) => s.key === 'tax')!.status).toBe('open');
  });
});

describe('document tags', () => {
  it('lower-cases, trims, de-duplicates and rejects what the database would', () => {
    expect(normalizeTags([' Policy ', 'policy', '2026', 'bad,tag', '', 'x'.repeat(41)])).toEqual({
      tags: ['policy', '2026'],
      rejected: ['bad,tag', 'x'.repeat(41)],
    });
  });
  it('keeps at most 20 tags', () => {
    const many = Array.from({ length: 25 }, (_, i) => `t${i}`);
    const r = normalizeTags(many);
    expect(r.tags).toHaveLength(20);
    expect(r.rejected).toHaveLength(5);
  });
});
