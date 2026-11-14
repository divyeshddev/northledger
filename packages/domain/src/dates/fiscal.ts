import {
  addDays,
  compareDates,
  daysBetween,
  daysInMonth,
  fromYMD,
  lastDayOfMonth,
  toYMD,
  type IsoDate,
} from './iso-date';

/** An inclusive date range. */
export interface DateRange {
  start: IsoDate;
  end: IsoDate;
}

export interface FiscalYear extends DateRange {
  /** Label = calendar year in which the fiscal year ends. */
  label: number;
}

/**
 * A recurring year-end such as { month: 12, day: 31 } or { month: 2, day: 29 }.
 * A day beyond the month's length in a given year clamps to the month's last
 * day (so "Feb 29" means "last day of February" in common years).
 */
export interface YearEnd {
  month: number;
  day: number;
}

export class FiscalYearError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FiscalYearError';
  }
}

function yearEndIn(calendarYear: number, ye: YearEnd): IsoDate {
  if (ye.month < 1 || ye.month > 12 || ye.day < 1 || ye.day > 31) {
    throw new FiscalYearError(`Invalid year-end ${ye.month}/${ye.day}.`);
  }
  return fromYMD({
    year: calendarYear,
    month: ye.month,
    day: Math.min(ye.day, daysInMonth(calendarYear, ye.month)),
  });
}

export function isInRange(date: IsoDate, range: DateRange): boolean {
  return compareDates(date, range.start) >= 0 && compareDates(date, range.end) <= 0;
}

/**
 * The fiscal year (for a corporation with a steady annual year-end) that
 * contains `date`. For short first years or changed year-ends use
 * `findFiscalYear` with the stored fiscal_years ranges instead (D-8).
 */
export function fiscalYearFor(date: IsoDate, yearEnd: YearEnd): FiscalYear {
  const { year } = toYMD(date);
  const thisYearEnd = yearEndIn(year, yearEnd);
  const end = compareDates(date, thisYearEnd) <= 0 ? thisYearEnd : yearEndIn(year + 1, yearEnd);
  const endYear = toYMD(end).year;
  const start = addDays(yearEndIn(endYear - 1, yearEnd), 1);
  return { start, end, label: endYear };
}

/** Look a date up in explicit stored fiscal-year ranges. Returns undefined if none contains it. */
export function findFiscalYear(
  date: IsoDate,
  years: readonly FiscalYear[],
): FiscalYear | undefined {
  return years.find((fy) => isInRange(date, fy));
}

/**
 * Check explicit fiscal years are ordered, non-overlapping, gap-free and each
 * no longer than 53 weeks. Throws FiscalYearError with a plain-language reason.
 */
export function validateFiscalYears(years: readonly FiscalYear[]): void {
  for (let i = 0; i < years.length; i++) {
    const fy = years[i]!;
    if (compareDates(fy.start, fy.end) > 0) {
      throw new FiscalYearError(`Fiscal year ${fy.label} ends before it starts.`);
    }
    if (daysBetween(fy.start, fy.end) + 1 > 371) {
      throw new FiscalYearError(`Fiscal year ${fy.label} is longer than 53 weeks.`);
    }
    const prev = years[i - 1];
    if (prev && daysBetween(prev.end, fy.start) !== 1) {
      throw new FiscalYearError(
        `Fiscal year ${fy.label} must start the day after fiscal year ${prev.label} ends.`,
      );
    }
  }
}

/** Calendar-month periods inside a range, clipped to the range at both ends. */
export function monthPeriods(range: DateRange): DateRange[] {
  const out: DateRange[] = [];
  let cursor = range.start;
  while (compareDates(cursor, range.end) <= 0) {
    const { year, month } = toYMD(cursor);
    const monthEnd = lastDayOfMonth(year, month);
    const end = compareDates(monthEnd, range.end) < 0 ? monthEnd : range.end;
    out.push({ start: cursor, end });
    cursor = addDays(end, 1);
  }
  return out;
}

/**
 * Fiscal quarters: consecutive groups of three month periods counted from the range start. Quarters
 * always end on a month end, so a mid-month start (a short first fiscal year) gives a first quarter that
 * runs to the end of its third month and a final quarter that may be shorter than three months.
 */
export function quarterPeriods(range: DateRange): DateRange[] {
  const months = monthPeriods(range);
  const out: DateRange[] = [];
  for (let i = 0; i < months.length; i += 3) {
    out.push({ start: months[i]!.start, end: months[Math.min(i + 2, months.length - 1)]!.end });
  }
  return out;
}
