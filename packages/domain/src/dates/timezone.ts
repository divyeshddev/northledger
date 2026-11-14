import { fromYMD, parseIsoDate, type IsoDate } from './iso-date';

/** Source of "now". Inject a fixed clock in tests; never read the system clock inside domain logic. */
export type Clock = () => Date;
export const systemClock: Clock = () => new Date();

export class InvalidTimeZoneError extends Error {
  constructor(zone: string) {
    super(`"${zone}" is not a recognised IANA time zone.`);
    this.name = 'InvalidTimeZoneError';
  }
}

/**
 * The calendar date an instant falls on in a corporation's IANA timezone
 * (e.g. "America/Toronto"). The corporation's zone, not the browser's, decides
 * which day a transaction belongs to.
 *
 * Requires `Intl.DateTimeFormat` with time zone support (Node, browsers,
 * recent Hermes). Verified for Node in tests; mobile support is a Phase 9 check.
 */
export function isoDateInZone(instant: Date, timeZone: string): IsoDate {
  if (Number.isNaN(instant.getTime())) throw new RangeError('Invalid instant.');
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(instant);
  } catch {
    throw new InvalidTimeZoneError(timeZone);
  }
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return fromYMD({ year: get('year'), month: get('month'), day: get('day') });
}

export function todayInZone(timeZone: string, clock: Clock = systemClock): IsoDate {
  return isoDateInZone(clock(), timeZone);
}

export { parseIsoDate };
