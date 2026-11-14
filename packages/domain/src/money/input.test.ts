import { describe, expect, it } from 'vitest';
import { parseMoneyInput } from './input';

const ok = (s: string) => {
  const r = parseMoneyInput(s);
  if (!r.ok) throw new Error(`${s}: ${r.reason}`);
  return r.value.toString();
};

describe('parseMoneyInput', () => {
  it('parses common ways of typing amounts', () => {
    expect(ok('12')).toBe('12.00');
    expect(ok('1,234.5')).toBe('1234.50');
    expect(ok('$1,234,567.89')).toBe('1234567.89');
    expect(ok(' 0.5 ')).toBe('0.50');
    expect(ok('.5')).toBe('0.50');
    expect(ok('7.')).toBe('7.00');
    expect(ok('007')).toBe('7.00');
    expect(ok('1 234.00')).toBe('1234.00');
  });
  it('parses negatives', () => {
    expect(ok('-12.5')).toBe('-12.50');
    expect(ok('−12.5')).toBe('-12.50');
    expect(ok('(45.00)')).toBe('-45.00');
    expect(ok('-$3')).toBe('-3.00');
    expect(ok('-0')).toBe('0.00');
  });
  it('reports, never rounds, extra decimals', () => {
    expect(parseMoneyInput('1.005')).toEqual({ ok: false, reason: 'too_many_decimals' });
    expect(parseMoneyInput('0.999')).toEqual({ ok: false, reason: 'too_many_decimals' });
  });
  it('rejects junk', () => {
    expect(parseMoneyInput('')).toEqual({ ok: false, reason: 'empty' });
    expect(parseMoneyInput('   ')).toEqual({ ok: false, reason: 'empty' });
    for (const bad of [
      'abc',
      '1e3',
      '1,23',
      '12,34.00',
      '--1',
      '(-1)',
      '1.2.3',
      '$',
      '-',
      '1 000,50 CAD',
      '1_000',
    ]) {
      expect(parseMoneyInput(bad).ok, bad).toBe(false);
    }
  });
  it('handles huge values exactly', () => {
    expect(ok('9,007,199,254,740,993.01')).toBe('9007199254740993.01');
  });
});
