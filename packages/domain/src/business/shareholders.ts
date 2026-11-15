import { Dec, parseDecimal } from '../money/decimal';
import { compareDates, type IsoDate } from '../dates';

/** One dated holding of one share class (SCHEMA §5). Percentages are decimal strings with up to four places. */
export interface Holding {
  shareholderId: string;
  shareClass: string;
  isVoting: boolean;
  percentage: string;
  effectiveFrom: IsoDate | string;
  effectiveTo: IsoDate | string | null;
}

export function holdingsAsOf(holdings: readonly Holding[], date: IsoDate): Holding[] {
  return holdings.filter(
    (h) =>
      compareDates(h.effectiveFrom as IsoDate, date) <= 0 &&
      (h.effectiveTo === null || compareDates(date, h.effectiveTo as IsoDate) <= 0),
  );
}

export interface ClassTotal {
  shareClass: string;
  isVoting: boolean;
  total: string;
}

/** Total recorded percentage per share class on a date (classes are compared case-insensitively). */
export function classTotals(holdings: readonly Holding[], date: IsoDate): ClassTotal[] {
  const groups = new Map<string, { shareClass: string; isVoting: boolean; total: Dec }>();
  for (const h of holdingsAsOf(holdings, date)) {
    const key = h.shareClass.toLowerCase();
    const g = groups.get(key) ?? {
      shareClass: h.shareClass,
      isVoting: h.isVoting,
      total: new Dec(0),
    };
    g.total = g.total.plus(parseDecimal(h.percentage));
    groups.set(key, g);
  }
  return [...groups.values()].map((g) => ({
    shareClass: g.shareClass,
    isVoting: g.isVoting,
    total: g.total.toFixed(4),
  }));
}

export interface OwnershipAdvisory {
  level: 'info';
  message: string;
}

/**
 * Advisory, never a constraint: a class whose recorded holdings do not add up to 100% may simply be incomplete. It is shown as
 * information for the owner and the accountant; the corporation is not a minute book and this is not a determination.
 */
export function ownershipAdvisories(
  holdings: readonly Holding[],
  date: IsoDate,
): OwnershipAdvisory[] {
  return classTotals(holdings, date)
    .filter((c) => !new Dec(c.total).equals(100))
    .map((c) => ({
      level: 'info' as const,
      message: `The recorded holdings of “${c.shareClass}” add up to ${new Dec(c.total).toFixed(2)}%, not 100%. Check that every holder is recorded, and review it with your accountant.`,
    }));
}
