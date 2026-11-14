import { Dec, parseDecimal } from './decimal';
import { CENT_SCALE, roundToCents, type RoundingPolicy } from './rounding';

export class UnroundedMoneyError extends Error {
  constructor(value: string) {
    super(
      `Money value ${value} has more than ${CENT_SCALE} decimal places. Round it with a named rounding policy before storing or displaying it.`,
    );
    this.name = 'UnroundedMoneyError';
  }
}

export class AllocationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AllocationError';
  }
}

/**
 * An immutable CAD amount. Intermediate results (after multiplication or
 * division) may carry more than two decimal places; they cannot be turned into
 * a string for storage or display until `round()` has been called, so a figure
 * is never silently rounded.
 */
export class Money {
  readonly #value: Dec;

  private constructor(value: Dec) {
    this.#value = value.isZero() ? new Dec(0) : value;
  }

  static zero(): Money {
    return new Money(new Dec(0));
  }

  /** Parse a plain decimal string such as "1234.56". Numbers are rejected. */
  static parse(input: string): Money {
    return new Money(parseDecimal(input));
  }

  static sum(items: readonly Money[]): Money {
    return items.reduce((acc, m) => acc.add(m), Money.zero());
  }

  add(other: Money): Money {
    return new Money(this.#value.plus(other.#value));
  }

  sub(other: Money): Money {
    return new Money(this.#value.minus(other.#value));
  }

  neg(): Money {
    return new Money(this.#value.negated());
  }

  abs(): Money {
    return new Money(this.#value.abs());
  }

  /**
   * Multiply by a decimal-string factor (a rate, a quantity, a percentage as a
   * fraction). The result is NOT rounded; call `round()`.
   */
  times(factor: string): Money {
    return new Money(this.#value.times(parseDecimal(factor)));
  }

  /** Divide by a non-zero decimal-string divisor. Result is NOT rounded. */
  dividedBy(divisor: string): Money {
    const d = parseDecimal(divisor);
    if (d.isZero()) throw new RangeError('Division by zero.');
    return new Money(this.#value.dividedBy(d));
  }

  round(policy: RoundingPolicy): Money {
    return new Money(roundToCents(this.#value, policy));
  }

  isZero(): boolean {
    return this.#value.isZero();
  }
  isNegative(): boolean {
    return this.#value.isNegative() && !this.#value.isZero();
  }
  isPositive(): boolean {
    return this.#value.isPositive() && !this.#value.isZero();
  }
  hasCentPrecision(): boolean {
    return this.#value.decimalPlaces() <= CENT_SCALE;
  }

  /** -1, 0 or 1. */
  compare(other: Money): -1 | 0 | 1 {
    return this.#value.comparedTo(other.#value) as -1 | 0 | 1;
  }
  equals(other: Money): boolean {
    return this.#value.equals(other.#value);
  }

  /**
   * Canonical storage / API form: fixed two decimals, no exponent, never
   * "-0.00". Throws if the value is not at cent precision.
   */
  toString(): string {
    if (!this.hasCentPrecision()) throw new UnroundedMoneyError(this.#value.toFixed());
    return this.#value.toFixed(CENT_SCALE);
  }

  /** For JSON.stringify: money crosses every boundary as a decimal string. */
  toJSON(): string {
    return this.toString();
  }

  /** Exact (unrounded) decimal string, for diagnostics and tests only. */
  toExactString(): string {
    return this.#value.toFixed();
  }
}

/**
 * Split `total` across `weights` so the parts are at cent precision and sum to
 * `total` exactly (largest-remainder method).
 *
 * - `total` must already be at cent precision.
 * - Weights are non-negative decimal strings with a positive sum.
 * - Ties on the fractional remainder go to the lowest index (deterministic).
 * - A negative total is allocated as its absolute value and negated, so
 *   allocate(-x) is exactly the mirror of allocate(x).
 */
export function allocate(total: Money, weights: readonly string[]): Money[] {
  if (weights.length === 0) throw new AllocationError('Allocation needs at least one weight.');
  if (!total.hasCentPrecision()) throw new UnroundedMoneyError(total.toExactString());

  const w = weights.map((x) => parseDecimal(x));
  if (w.some((x) => x.isNegative())) throw new AllocationError('Weights cannot be negative.');
  const weightSum = w.reduce((a, b) => a.plus(b), new Dec(0));
  if (weightSum.isZero()) throw new AllocationError('Weights must have a positive sum.');

  const negative = total.isNegative();
  const cents = new Dec(total.abs().toExactString()).times(100); // integer
  const exact = w.map((x) => cents.times(x).dividedBy(weightSum));
  const floors = exact.map((x) => x.floor());
  let leftover = cents.minus(floors.reduce((a, b) => a.plus(b), new Dec(0))).toNumber();

  const order = exact
    .map((x, i) => ({ i, rem: x.minus(floors[i]!) }))
    .sort((a, b) => b.rem.comparedTo(a.rem) || a.i - b.i);

  const result = floors.map((f) => f);
  for (const { i } of order) {
    if (leftover <= 0) break;
    // Never hand a cent to a zero-weight line.
    if (w[i]!.isZero()) continue;
    result[i] = result[i]!.plus(1);
    leftover -= 1;
  }
  if (leftover !== 0) throw new AllocationError('Allocation could not distribute every cent.');

  return result.map((c) => {
    const m = Money.parse(c.dividedBy(100).toFixed(CENT_SCALE));
    return negative ? m.neg() : m;
  });
}
