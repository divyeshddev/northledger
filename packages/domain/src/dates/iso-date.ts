/**
 * A calendar date with no time and no timezone: "YYYY-MM-DD".
 * All arithmetic here is integer civil-calendar maths (proleptic Gregorian). It
 * never builds a local-time `Date`, so the browser's clock and timezone cannot
 * change a result (CLAUDE.md §7).
 */
export type IsoDate = string & { readonly __brand: 'IsoDate' };

export class InvalidDateError extends Error {
  constructor(input: string) {
    super(`"${input}" is not a valid calendar date (expected YYYY-MM-DD).`);
    this.name = 'InvalidDateError';
  }
}

const SHAPE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function isValidIsoDate(input: string): input is IsoDate {
  const m = SHAPE.exec(input);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  return y >= 1 && mo >= 1 && mo <= 12 && d >= 1 && d <= daysInMonth(y, mo);
}

export function parseIsoDate(input: string): IsoDate {
  if (!isValidIsoDate(input)) throw new InvalidDateError(input);
  return input;
}

export interface YMD {
  year: number;
  month: number;
  day: number;
}

export function toYMD(date: IsoDate): YMD {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return { year: y, month: m, day: d };
}

export function fromYMD({ year, month, day }: YMD): IsoDate {
  const s = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return parseIsoDate(s);
}

/** Days since 1970-01-01 (Howard Hinnant's days_from_civil). */
export function toEpochDay(date: IsoDate): number {
  const { year, month, day } = toYMD(date);
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

export function fromEpochDay(epochDay: number): IsoDate {
  const z = epochDay + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365,
  );
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp < 10 ? mp + 3 : mp - 9;
  return fromYMD({ year: month <= 2 ? y + 1 : y, month, day });
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return fromEpochDay(toEpochDay(date) + days);
}

/** Calendar-month addition; a day past the end of the target month clamps to its last day. */
export function addMonths(date: IsoDate, months: number): IsoDate {
  const { year, month, day } = toYMD(date);
  const total = year * 12 + (month - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (((total % 12) + 12) % 12) + 1;
  return fromYMD({ year: ny, month: nm, day: Math.min(day, daysInMonth(ny, nm)) });
}

/** Whole days from `a` to `b` (positive when b is later). */
export function daysBetween(a: IsoDate, b: IsoDate): number {
  return toEpochDay(b) - toEpochDay(a);
}

export function compareDates(a: IsoDate, b: IsoDate): -1 | 0 | 1 {
  return a < b ? -1 : a > b ? 1 : 0; // fixed-width ISO strings sort chronologically
}

/** 0 = Sunday … 6 = Saturday. */
export function dayOfWeek(date: IsoDate): number {
  return (((toEpochDay(date) + 4) % 7) + 7) % 7; // 1970-01-01 was a Thursday
}

export function lastDayOfMonth(year: number, month: number): IsoDate {
  return fromYMD({ year, month, day: daysInMonth(year, month) });
}
