import Decimal from 'decimal.js';

/**
 * A private Decimal constructor. Never mutate the global Decimal config: other
 * code (or a dependency) must not be able to change financial behaviour.
 * 40 significant digits is far beyond any intermediate value we produce
 * (amounts are numeric(19,2), rates numeric(19,8)).
 */
export const Dec = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
  toExpNeg: -1_000_000,
  toExpPos: 1_000_000,
});
export type Dec = InstanceType<typeof Dec>;

const DECIMAL_STRING = /^-?(0|[1-9]\d*)(\.\d+)?$/;

export class InvalidDecimalError extends Error {
  constructor(input: unknown) {
    super(
      typeof input === 'string'
        ? `"${input}" is not a plain decimal string (examples: "12", "-0.5", "1234.56").`
        : `Money values must be decimal strings, received ${typeof input}.`,
    );
    this.name = 'InvalidDecimalError';
  }
}

/**
 * Strict parser. JS numbers are rejected on purpose (CLAUDE.md §7: floats are
 * never the source of a financial figure). No exponents, no thousands
 * separators, no whitespace, no "+" sign, no leading zeros.
 */
export function parseDecimal(input: string): Dec {
  if (typeof input !== 'string' || !DECIMAL_STRING.test(input)) {
    throw new InvalidDecimalError(input);
  }
  return new Dec(input);
}
