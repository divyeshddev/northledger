import { Money } from './money';

export type MoneyInputResult =
  { ok: true; value: Money } | { ok: false; reason: 'empty' | 'invalid' | 'too_many_decimals' };

const GROUPED = /^\d{1,3}(,\d{3})+(\.\d*)?$/;
const PLAIN = /^(\d+(\.\d*)?|\.\d+)$/;

/**
 * Parse what a person types into a money field: "1,234.5", "$12", "(45.00)", "−3".
 * It never rounds. More than two decimal places is reported, not truncated, so a typo
 * cannot silently change a figure. One implementation shared by every money input.
 */
export function parseMoneyInput(text: string): MoneyInputResult {
  let s = text.replace(/[\s ]/g, '');
  if (s === '') return { ok: false, reason: 'empty' };

  let negative = false;
  if (s.startsWith('(') && s.endsWith(')')) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (s.startsWith('-') || s.startsWith('−')) {
    if (negative) return { ok: false, reason: 'invalid' };
    negative = true;
    s = s.slice(1);
  }
  if (s.startsWith('$')) s = s.slice(1);

  if (!(GROUPED.test(s) || PLAIN.test(s))) return { ok: false, reason: 'invalid' };
  s = s.replace(/,/g, '');
  if (s.startsWith('.')) s = `0${s}`;
  if (s.endsWith('.')) s = s.slice(0, -1);

  const [intPart = '0', frac = ''] = s.split('.');
  if (frac.length > 2) return { ok: false, reason: 'too_many_decimals' };
  const normalised = `${intPart.replace(/^0+(?=\d)/, '')}${frac ? `.${frac}` : ''}`;
  const value = Money.parse(normalised);
  return { ok: true, value: negative ? value.neg() : value };
}
