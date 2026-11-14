import { describe, expect, it } from 'vitest';
import {
  FiscalYearError,
  InvalidDateError,
  InvalidTimeZoneError,
  addDays,
  addMonths,
  daysBetween,
  fromEpochDay,
  toEpochDay,
  dayOfWeek,
  findFiscalYear,
  fiscalYearFor,
  isLeapYear,
  isValidIsoDate,
  isoDateInZone,
  monthPeriods,
  parseIsoDate,
  quarterPeriods,
  todayInZone,
  validateFiscalYears,
  type FiscalYear,
  type IsoDate,
} from './index';

const d = (s: string) => parseIsoDate(s);

describe('ISO dates', () => {
  it('validates strictly', () => {
    expect(isValidIsoDate('2024-02-29')).toBe(true);
    expect(isValidIsoDate('2023-02-29')).toBe(false);
    expect(isValidIsoDate('1900-02-29')).toBe(false);
    expect(isValidIsoDate('2000-02-29')).toBe(true);
    expect(isValidIsoDate('2024-13-01')).toBe(false);
    expect(isValidIsoDate('2024-1-1')).toBe(false);
    expect(isValidIsoDate('2024-04-31')).toBe(false);
    expect(() => parseIsoDate('2024-04-31')).toThrow(InvalidDateError);
  });
  it('knows leap years', () => {
    expect([1900, 2000, 2023, 2024, 2100].map(isLeapYear)).toEqual([
      false,
      true,
      false,
      true,
      false,
    ]);
  });
  it('adds days across month, year and leap boundaries', () => {
    expect(addDays(d('2023-12-31'), 1)).toBe('2024-01-01');
    expect(addDays(d('2024-02-28'), 1)).toBe('2024-02-29');
    expect(addDays(d('2023-02-28'), 1)).toBe('2023-03-01');
    expect(addDays(d('2024-03-01'), -1)).toBe('2024-02-29');
    expect(addDays(d('1970-01-01'), 0)).toBe('1970-01-01');
    expect(addDays(d('1969-12-31'), 1)).toBe('1970-01-01');
    expect(addDays(d('2024-01-01'), 366)).toBe('2025-01-01');
  });
  it('adds months with end-of-month clamping', () => {
    expect(addMonths(d('2024-01-31'), 1)).toBe('2024-02-29');
    expect(addMonths(d('2023-01-31'), 1)).toBe('2023-02-28');
    expect(addMonths(d('2024-11-30'), 3)).toBe('2025-02-28');
    expect(addMonths(d('2024-03-15'), -3)).toBe('2023-12-15');
    expect(addMonths(d('2024-12-01'), 12)).toBe('2025-12-01');
  });
  it('counts days and weekdays', () => {
    expect(daysBetween(d('2024-01-01'), d('2024-12-31'))).toBe(365);
    expect(daysBetween(d('2024-03-01'), d('2024-02-01'))).toBe(-29);
    expect(dayOfWeek(d('1970-01-01'))).toBe(4);
    expect(dayOfWeek(d('2024-02-29'))).toBe(4); // Thursday
    expect(dayOfWeek(d('2026-11-13'))).toBe(5); // Friday
  });
  it('round-trips epoch days for a wide span', () => {
    let day: IsoDate = d('1999-12-25');
    for (let i = 0; i < 12000; i++) {
      const next = addDays(day, 1);
      expect(daysBetween(day, next)).toBe(1);
      day = next;
    }
    expect(day).toBe('2032-11-01');
    // Cross-check every day against the platform's UTC calendar (test-only use of Date).
    const utc = (iso: string) =>
      Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000;
    for (const probe of ['1600-03-01', '1900-02-28', '2000-02-29', '2100-03-01', '2400-12-31']) {
      expect(toEpochDay(d(probe))).toBe(utc(probe));
      expect(fromEpochDay(utc(probe))).toBe(probe);
    }
  });
});

describe('fiscal year from a steady year-end', () => {
  const dec31 = { month: 12, day: 31 };
  const jun30 = { month: 6, day: 30 };

  it('calendar year', () => {
    expect(fiscalYearFor(d('2025-06-15'), dec31)).toEqual({
      start: '2025-01-01',
      end: '2025-12-31',
      label: 2025,
    });
  });
  it('treats year-end day itself as the last day of the year, next day as the first of the next', () => {
    expect(fiscalYearFor(d('2025-12-31'), dec31).label).toBe(2025);
    expect(fiscalYearFor(d('2026-01-01'), dec31).label).toBe(2026);
    expect(fiscalYearFor(d('2025-06-30'), jun30)).toEqual({
      start: '2024-07-01',
      end: '2025-06-30',
      label: 2025,
    });
    expect(fiscalYearFor(d('2025-07-01'), jun30)).toEqual({
      start: '2025-07-01',
      end: '2026-06-30',
      label: 2026,
    });
  });
  it('handles a Feb 29 / last-day-of-February year-end', () => {
    const feb = { month: 2, day: 29 };
    expect(fiscalYearFor(d('2024-02-29'), feb)).toEqual({
      start: '2023-03-01',
      end: '2024-02-29',
      label: 2024,
    });
    expect(fiscalYearFor(d('2024-03-01'), feb)).toEqual({
      start: '2024-03-01',
      end: '2025-02-28',
      label: 2025,
    });
    expect(fiscalYearFor(d('2025-02-28'), feb).end).toBe('2025-02-28');
    expect(fiscalYearFor(d('2025-03-01'), feb).start).toBe('2025-03-01');
    expect(fiscalYearFor(d('2028-02-29'), feb).end).toBe('2028-02-29');
  });
  it('a fixed Feb 28 year-end stays Feb 28 even in a leap year', () => {
    // Feb 29 2024 falls after a Feb 28 year-end, so it is the FIRST day of the next year.
    expect(fiscalYearFor(d('2024-02-29'), { month: 2, day: 28 })).toEqual({
      start: '2024-02-29',
      end: '2025-02-28',
      label: 2025,
    });
  });
  it('rejects an invalid year-end', () => {
    expect(() => fiscalYearFor(d('2025-01-01'), { month: 13, day: 1 })).toThrow(FiscalYearError);
  });
});

describe('explicit fiscal years (short first year, changed year-end)', () => {
  const years: FiscalYear[] = [
    { label: 2023, start: d('2023-09-12'), end: d('2023-12-31') }, // short first year
    { label: 2024, start: d('2024-01-01'), end: d('2024-12-31') },
    { label: 2025, start: d('2025-01-01'), end: d('2025-06-30') }, // year-end changed to June
    { label: 2026, start: d('2025-07-01'), end: d('2026-06-30') },
  ];
  it('is valid and finds dates', () => {
    expect(() => validateFiscalYears(years)).not.toThrow();
    expect(findFiscalYear(d('2023-09-12'), years)?.label).toBe(2023);
    expect(findFiscalYear(d('2023-09-11'), years)).toBeUndefined();
    expect(findFiscalYear(d('2025-06-30'), years)?.label).toBe(2025);
    expect(findFiscalYear(d('2025-07-01'), years)?.label).toBe(2026);
  });
  it('detects gaps, overlaps and over-long years', () => {
    const [a, b] = years as [FiscalYear, FiscalYear];
    expect(() => validateFiscalYears([a, { ...b, start: d('2024-01-02') }])).toThrow(
      FiscalYearError,
    );
    expect(() => validateFiscalYears([a, { ...b, start: d('2023-12-31') }])).toThrow(
      FiscalYearError,
    );
    expect(() =>
      validateFiscalYears([{ label: 2030, start: d('2029-01-01'), end: d('2030-06-01') }]),
    ).toThrow(/longer than 53 weeks/);
    expect(() =>
      validateFiscalYears([{ label: 1, start: d('2024-02-01'), end: d('2024-01-01') }]),
    ).toThrow(/ends before/);
  });
});

describe('period helpers', () => {
  it('splits a fiscal year into month periods, clipping a short first year', () => {
    const periods = monthPeriods({ start: d('2023-09-12'), end: d('2023-12-31') });
    expect(periods).toEqual([
      { start: '2023-09-12', end: '2023-09-30' },
      { start: '2023-10-01', end: '2023-10-31' },
      { start: '2023-11-01', end: '2023-11-30' },
      { start: '2023-12-01', end: '2023-12-31' },
    ]);
  });
  it('leap-year February is 29 days', () => {
    const feb = monthPeriods({ start: d('2024-01-01'), end: d('2024-12-31') })[1]!;
    expect(feb).toEqual({ start: '2024-02-01', end: '2024-02-29' });
    expect(monthPeriods({ start: d('2024-01-01'), end: d('2024-12-31') })).toHaveLength(12);
  });
  it('keeps quarters on month boundaries for a mid-month start (short first year)', () => {
    expect(quarterPeriods({ start: d('2023-09-12'), end: d('2023-12-31') })).toEqual([
      { start: '2023-09-12', end: '2023-11-30' },
      { start: '2023-12-01', end: '2023-12-31' },
    ]);
  });
  it('builds fiscal quarters from the year start (June year-end)', () => {
    expect(quarterPeriods({ start: d('2024-07-01'), end: d('2025-06-30') })).toEqual([
      { start: '2024-07-01', end: '2024-09-30' },
      { start: '2024-10-01', end: '2024-12-31' },
      { start: '2025-01-01', end: '2025-03-31' },
      { start: '2025-04-01', end: '2025-06-30' },
    ]);
  });
});

describe('timezone handling', () => {
  it('uses the corporation zone, not UTC, to pick the date', () => {
    // 2025-01-01 03:30 UTC is still 2024-12-31 in Toronto (UTC-5).
    expect(isoDateInZone(new Date('2025-01-01T03:30:00Z'), 'America/Toronto')).toBe('2024-12-31');
    expect(isoDateInZone(new Date('2025-01-01T03:30:00Z'), 'UTC')).toBe('2025-01-01');
    expect(isoDateInZone(new Date('2025-01-01T03:30:00Z'), 'Pacific/Auckland')).toBe('2025-01-01');
  });
  it('flips exactly at local midnight', () => {
    expect(isoDateInZone(new Date('2025-01-01T04:59:59Z'), 'America/Toronto')).toBe('2024-12-31');
    expect(isoDateInZone(new Date('2025-01-01T05:00:00Z'), 'America/Toronto')).toBe('2025-01-01');
  });
  it('handles DST transitions in America/Toronto', () => {
    // Spring forward 2025-03-09 (EST->EDT at 07:00Z): the day still has one date.
    expect(isoDateInZone(new Date('2025-03-09T06:59:00Z'), 'America/Toronto')).toBe('2025-03-09');
    expect(isoDateInZone(new Date('2025-03-09T07:00:00Z'), 'America/Toronto')).toBe('2025-03-09');
    expect(isoDateInZone(new Date('2025-03-10T03:59:00Z'), 'America/Toronto')).toBe('2025-03-09');
    expect(isoDateInZone(new Date('2025-03-10T04:00:00Z'), 'America/Toronto')).toBe('2025-03-10');
    // Fall back 2025-11-02 (EDT->EST at 06:00Z); midnight Nov 3 is 05:00Z.
    expect(isoDateInZone(new Date('2025-11-03T04:59:00Z'), 'America/Toronto')).toBe('2025-11-02');
    expect(isoDateInZone(new Date('2025-11-03T05:00:00Z'), 'America/Toronto')).toBe('2025-11-03');
  });
  it('uses an injected clock and rejects bad zones', () => {
    expect(todayInZone('America/Toronto', () => new Date('2024-02-29T04:59:00Z'))).toBe(
      '2024-02-28',
    );
    expect(() => isoDateInZone(new Date(), 'Not/AZone')).toThrow(InvalidTimeZoneError);
    expect(() => isoDateInZone(new Date('nope'), 'UTC')).toThrow(RangeError);
    expect(() => isoDateInZone(new Date('nope'), 'UTC')).not.toThrow(InvalidTimeZoneError);
  });
});
