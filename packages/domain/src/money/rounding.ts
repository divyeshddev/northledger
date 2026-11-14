import type Decimal from 'decimal.js';
import { Dec } from './decimal';

/**
 * Every rounding step in the product names one of these policies. There is no
 * default: callers must choose, so a rounding decision is always visible in the
 * code and in tests.
 *
 * - HALF_UP_CENTS      half away from zero (0.005 -> 0.01, -0.005 -> -0.01).
 *                      The ordinary commercial rule and the default for tax
 *                      lines unless a rule version says otherwise.
 * - HALF_EVEN_CENTS    banker's rounding. Only where a rule explicitly says so.
 * - DOWN_CENTS         toward zero (truncate). For caps and allocations.
 * - UP_CENTS           away from zero for any non-zero remainder.
 */
export const RoundingPolicy = {
  HALF_UP_CENTS: 'HALF_UP_CENTS',
  HALF_EVEN_CENTS: 'HALF_EVEN_CENTS',
  DOWN_CENTS: 'DOWN_CENTS',
  UP_CENTS: 'UP_CENTS',
} as const;
export type RoundingPolicy = (typeof RoundingPolicy)[keyof typeof RoundingPolicy];

const MODE: Record<RoundingPolicy, Decimal.Rounding> = {
  HALF_UP_CENTS: Dec.ROUND_HALF_UP,
  HALF_EVEN_CENTS: Dec.ROUND_HALF_EVEN,
  DOWN_CENTS: Dec.ROUND_DOWN,
  UP_CENTS: Dec.ROUND_UP,
};

export const CENT_SCALE = 2;

export function roundToCents(value: Dec, policy: RoundingPolicy): Dec {
  const rounded = value.toDecimalPlaces(CENT_SCALE, MODE[policy]);
  // Normalise negative zero so "-0.00" can never be produced.
  return rounded.isZero() ? new Dec(0) : rounded;
}
