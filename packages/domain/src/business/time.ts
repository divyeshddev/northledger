import { Dec, parseDecimal } from '../money/decimal';
import { addDays, dayOfWeek, type IsoDate } from '../dates';

/**
 * Time-entry arithmetic (spec 9.3). Quantities are decimals (numeric(9,2)): they are summed with the decimal type, never with
 * floats, and hours and days are never added together.
 */
export type TimeUnit = 'hours' | 'days';

export interface TimeEntryLike {
  id: string;
  contractId: string;
  date: IsoDate | string;
  /** A plain decimal string such as "7.50". */
  quantity: string;
  unit: TimeUnit;
  billable: boolean;
}

function sum(values: readonly string[]): Dec {
  return values.reduce((acc, v) => acc.plus(parseDecimal(v)), new Dec(0));
}

/** Sum of quantities, two decimal places. Throws if the entries mix units. */
export function sumQuantity(entries: readonly Pick<TimeEntryLike, 'quantity' | 'unit'>[]): string {
  const units = new Set(entries.map((e) => e.unit));
  if (units.size > 1) throw new Error('Hours and days cannot be added together.');
  return sum(entries.map((e) => e.quantity)).toFixed(2);
}

export interface UnitTotals {
  hours: string;
  days: string;
}

export function totalsByUnit(entries: readonly TimeEntryLike[]): UnitTotals {
  return {
    hours: sum(entries.filter((e) => e.unit === 'hours').map((e) => e.quantity)).toFixed(2),
    days: sum(entries.filter((e) => e.unit === 'days').map((e) => e.quantity)).toFixed(2),
  };
}

export interface BillableSplit {
  billable: UnitTotals;
  nonBillable: UnitTotals;
}

export function billableSplit(entries: readonly TimeEntryLike[]): BillableSplit {
  return {
    billable: totalsByUnit(entries.filter((e) => e.billable)),
    nonBillable: totalsByUnit(entries.filter((e) => !e.billable)),
  };
}

export function totalsByContract(entries: readonly TimeEntryLike[]): Map<string, UnitTotals> {
  const groups = new Map<string, TimeEntryLike[]>();
  for (const e of entries) groups.set(e.contractId, [...(groups.get(e.contractId) ?? []), e]);
  return new Map([...groups].map(([id, list]) => [id, totalsByUnit(list)]));
}

/** First day of the week containing `date`. `weekStartsOn`: 0 = Sunday … 1 = Monday (default). */
export function weekStartFor(date: IsoDate, weekStartsOn = 1): IsoDate {
  const back = (dayOfWeek(date) - weekStartsOn + 7) % 7;
  return addDays(date, -back);
}

export function weekDates(weekStart: IsoDate): IsoDate[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

export interface GridCell {
  date: IsoDate;
  /** Total quantity in the cell, two decimals; "0.00" when empty. */
  total: string;
  entryIds: string[];
  /** One entry: the grid can edit it in place. Several: the cell is read-only (open the list). */
  editableEntryId: string | null;
}
export interface GridRow {
  contractId: string;
  unit: TimeUnit;
  cells: GridCell[];
  rowTotal: string;
}
export interface WeekGrid {
  weekStart: IsoDate;
  dates: IsoDate[];
  rows: GridRow[];
  dayTotals: UnitTotals[];
  weekTotals: UnitTotals;
}

/**
 * The weekly grid: one row per (contract, unit) that has time in the week or is listed in `contractIds` (so a contract can be
 * filled in from empty), one cell per day. Entries outside the week are ignored.
 */
export function buildWeekGrid(
  entries: readonly TimeEntryLike[],
  weekStart: IsoDate,
  contracts: readonly { contractId: string; unit: TimeUnit }[] = [],
): WeekGrid {
  const dates = weekDates(weekStart);
  const inWeek = entries.filter((e) => dates.includes(e.date as IsoDate));
  const keys = new Map<string, { contractId: string; unit: TimeUnit }>();
  for (const c of contracts) keys.set(`${c.contractId}|${c.unit}`, c);
  for (const e of inWeek)
    keys.set(`${e.contractId}|${e.unit}`, { contractId: e.contractId, unit: e.unit });
  const rows: GridRow[] = [...keys.values()].map((k) => {
    const mine = inWeek.filter((e) => e.contractId === k.contractId && e.unit === k.unit);
    const cells = dates.map((date) => {
      const here = mine.filter((e) => e.date === date);
      return {
        date,
        total: sum(here.map((e) => e.quantity)).toFixed(2),
        entryIds: here.map((e) => e.id),
        editableEntryId: here.length === 1 ? here[0]!.id : null,
      };
    });
    return { ...k, cells, rowTotal: sum(mine.map((e) => e.quantity)).toFixed(2) };
  });
  const dayTotals = dates.map((d) => totalsByUnit(inWeek.filter((e) => e.date === d)));
  return { weekStart, dates, rows, dayTotals, weekTotals: totalsByUnit(inWeek) };
}

/** Days on which more than 24 hours are recorded across contracts (impossible; shown as a warning, never silently fixed). */
export function overbookedDays(entries: readonly TimeEntryLike[]): string[] {
  const perDay = new Map<string, Dec>();
  for (const e of entries.filter((x) => x.unit === 'hours')) {
    perDay.set(e.date, (perDay.get(e.date) ?? new Dec(0)).plus(parseDecimal(e.quantity)));
  }
  return [...perDay]
    .filter(([, h]) => h.greaterThan(24))
    .map(([d]) => d)
    .sort();
}

/** Valid size of one entry (mirrors the CHECK): hours 0 < q <= 24, days 0 < q <= 1, at most two decimals. */
export function quantityProblem(quantity: string, unit: TimeUnit): string | null {
  let q: Dec;
  try {
    q = parseDecimal(quantity);
  } catch {
    return 'Enter a number such as 7.5.';
  }
  if (q.decimalPlaces() > 2) return 'Use at most two decimal places.';
  if (q.lessThanOrEqualTo(0)) return 'Enter more than zero.';
  if (unit === 'hours' && q.greaterThan(24)) return 'An entry cannot be more than 24 hours.';
  if (unit === 'days' && q.greaterThan(1)) return 'An entry cannot be more than one day.';
  return null;
}
