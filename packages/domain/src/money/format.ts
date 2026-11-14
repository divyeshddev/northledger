import type { Money } from './money';

export type MoneyLocale = 'en-CA' | 'fr-CA';
export type NegativeStyle = 'minus' | 'parentheses';

export interface FormatMoneyOptions {
  locale?: MoneyLocale;
  /** "minus" uses a true minus sign (U+2212). "parentheses" is accounting style. */
  negative?: NegativeStyle;
  /** Include the "$" symbol. Default true. */
  symbol?: boolean;
}

const TRUE_MINUS = '−';
const NBSP = ' ';

function group(intPart: string, sep: string): string {
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
}

/**
 * Deterministic display formatting for an already-rounded Money. Hand written
 * rather than Intl-based so output is identical on Node, browsers and Hermes
 * and never passes through a binary float.
 */
export function formatMoney(money: Money, options: FormatMoneyOptions = {}): string {
  const { locale = 'en-CA', negative = 'minus', symbol = true } = options;
  const canonical = money.abs().toString(); // throws if not cent precision
  const [intPart = '0', cents = '00'] = canonical.split('.');
  const fr = locale === 'fr-CA';
  const body = fr ? `${group(intPart, NBSP)},${cents}` : `${group(intPart, ',')}.${cents}`;
  const withSymbol = !symbol ? body : fr ? `${body}${NBSP}$` : `$${body}`;
  if (!money.isNegative()) return withSymbol;
  return negative === 'parentheses' ? `(${withSymbol})` : `${TRUE_MINUS}${withSymbol}`;
}
