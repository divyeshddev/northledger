import { describe, expect, it } from 'vitest';
import {
  AllocationError,
  InvalidDecimalError,
  Money,
  RoundingPolicy,
  UnroundedMoneyError,
  allocate,
  formatMoney,
} from './index';

const m = (s: string) => Money.parse(s);

describe('Money.parse', () => {
  it('accepts plain decimal strings', () => {
    expect(m('0').toString()).toBe('0.00');
    expect(m('12').toString()).toBe('12.00');
    expect(m('-0.5').toString()).toBe('-0.50');
    expect(m('1234.56').toString()).toBe('1234.56');
  });

  it('rejects JS numbers at runtime', () => {
    // @ts-expect-error numbers are not accepted by type either
    expect(() => Money.parse(12.5)).toThrow(InvalidDecimalError);
  });

  it.each([
    '',
    ' 1',
    '1 ',
    '1e3',
    '1,000.00',
    '+5',
    '01',
    '.5',
    '5.',
    '--1',
    'NaN',
    'Infinity',
    '$5',
  ])('rejects %j', (bad) => {
    expect(() => Money.parse(bad)).toThrow(InvalidDecimalError);
  });

  it('is exact above 2^53 (no float round trip)', () => {
    expect(m('9007199254740993.01').add(m('0.01')).toString()).toBe('9007199254740993.02');
    expect(m('99999999999999999.99').toString()).toBe('99999999999999999.99');
  });

  it('does not suffer binary float drift', () => {
    expect(m('0.1').add(m('0.2')).toString()).toBe('0.30');
    expect(m('1.10').times('3').round(RoundingPolicy.HALF_UP_CENTS).toString()).toBe('3.30');
  });
});

describe('rounding policies', () => {
  const cases: Array<[string, string, string, string, string]> = [
    // input, HALF_UP, HALF_EVEN, DOWN, UP
    ['0.004', '0.00', '0.00', '0.00', '0.01'],
    ['0.005', '0.01', '0.00', '0.00', '0.01'],
    ['0.015', '0.02', '0.02', '0.01', '0.02'],
    ['0.025', '0.03', '0.02', '0.02', '0.03'],
    ['0.0051', '0.01', '0.01', '0.00', '0.01'],
    ['-0.004', '0.00', '0.00', '0.00', '-0.01'],
    ['-0.005', '-0.01', '0.00', '0.00', '-0.01'],
    ['-0.015', '-0.02', '-0.02', '-0.01', '-0.02'],
    ['-0.025', '-0.03', '-0.02', '-0.02', '-0.03'],
    ['2.675', '2.68', '2.68', '2.67', '2.68'],
    ['1.005', '1.01', '1.00', '1.00', '1.01'],
  ];
  it.each(cases)('rounds %s', (input, up, even, down, awayUp) => {
    const v = m(input);
    expect(v.round(RoundingPolicy.HALF_UP_CENTS).toString()).toBe(up);
    expect(v.round(RoundingPolicy.HALF_EVEN_CENTS).toString()).toBe(even);
    expect(v.round(RoundingPolicy.DOWN_CENTS).toString()).toBe(down);
    expect(v.round(RoundingPolicy.UP_CENTS).toString()).toBe(awayUp);
  });

  it('never produces negative zero', () => {
    const r = m('-0.004').round(RoundingPolicy.HALF_UP_CENTS);
    expect(r.toString()).toBe('0.00');
    expect(r.isNegative()).toBe(false);
    expect(m('-0').toString()).toBe('0.00');
    expect(m('5').sub(m('5')).toString()).toBe('0.00');
    expect(m('0').neg().toString()).toBe('0.00');
  });

  it('computes 13% HST on typical amounts with explicit rounding', () => {
    expect(m('100.00').times('0.13').round(RoundingPolicy.HALF_UP_CENTS).toString()).toBe('13.00');
    expect(m('19.99').times('0.13').round(RoundingPolicy.HALF_UP_CENTS).toString()).toBe('2.60'); // 2.5987
    expect(m('0.35').times('0.13').round(RoundingPolicy.HALF_UP_CENTS).toString()).toBe('0.05'); // 0.0455
    expect(m('0.50').times('0.13').round(RoundingPolicy.HALF_UP_CENTS).toString()).toBe('0.07'); // 0.065
  });
});

describe('unrounded values cannot leak', () => {
  it('toString throws until rounded', () => {
    const v = m('10.00').dividedBy('3');
    expect(() => v.toString()).toThrow(UnroundedMoneyError);
    expect(() => JSON.stringify({ v })).toThrow(UnroundedMoneyError);
    expect(v.round(RoundingPolicy.HALF_UP_CENTS).toString()).toBe('3.33');
  });
  it('rejects division by zero', () => {
    expect(() => m('1').dividedBy('0')).toThrow(RangeError);
  });
  it('serialises as a string in JSON', () => {
    expect(JSON.stringify({ total: m('5') })).toBe('{"total":"5.00"}');
  });
});

describe('arithmetic helpers', () => {
  it('sums, compares and signs', () => {
    expect(Money.sum([m('0.10'), m('0.20'), m('0.30')]).toString()).toBe('0.60');
    expect(Money.sum([]).toString()).toBe('0.00');
    expect(m('1').compare(m('2'))).toBe(-1);
    expect(m('2.0').compare(m('2.00'))).toBe(0);
    expect(m('-3').isNegative()).toBe(true);
    expect(m('-3').abs().toString()).toBe('3.00');
  });
});

describe('allocate (largest remainder)', () => {
  const sum = (parts: Money[]) => Money.sum(parts).toString();

  it('splits 100.00 three ways and keeps the sum', () => {
    const parts = allocate(m('100.00'), ['1', '1', '1']).map(String);
    expect(parts).toEqual(['33.34', '33.33', '33.33']);
    expect(sum(allocate(m('100.00'), ['1', '1', '1']))).toBe('100.00');
  });

  it('breaks ties deterministically toward the lowest index', () => {
    expect(allocate(m('0.01'), ['1', '1']).map(String)).toEqual(['0.01', '0.00']);
    expect(allocate(m('0.02'), ['1', '1', '1']).map(String)).toEqual(['0.01', '0.01', '0.00']);
  });

  it('follows weights', () => {
    expect(allocate(m('10.00'), ['70', '20', '10']).map(String)).toEqual(['7.00', '2.00', '1.00']);
    expect(allocate(m('0.05'), ['0.5', '0.3', '0.2']).map(String)).toEqual([
      '0.03',
      '0.01',
      '0.01',
    ]);
  });

  it('mirrors for negative totals', () => {
    const pos = allocate(m('100.00'), ['1', '1', '1']).map(String);
    const neg = allocate(m('-100.00'), ['1', '1', '1']).map(String);
    expect(neg).toEqual(pos.map((p) => `-${p}`));
    expect(sum(allocate(m('-100.00'), ['1', '1', '1']))).toBe('-100.00');
  });

  it('handles zero total and zero-weight lines', () => {
    expect(allocate(m('0'), ['1', '2']).map(String)).toEqual(['0.00', '0.00']);
    expect(allocate(m('0.01'), ['0', '1']).map(String)).toEqual(['0.00', '0.01']);
  });

  it('sum invariant holds across many shapes', () => {
    const weights = [
      ['1', '1', '1', '1', '1', '1', '1'],
      ['0.333', '0.333', '0.334'],
      ['13', '5', '5', '77'],
      ['1', '0', '1'],
    ];
    for (const total of [
      '0.01',
      '0.99',
      '1.00',
      '99.99',
      '12345.67',
      '-7.77',
      '9007199254740993.01',
    ]) {
      for (const w of weights) {
        const parts = allocate(m(total), w);
        expect(Money.sum(parts).toString()).toBe(m(total).toString());
        expect(parts.every((p) => p.hasCentPrecision())).toBe(true);
      }
    }
  });

  it('rejects bad input', () => {
    expect(() => allocate(m('10'), [])).toThrow(AllocationError);
    expect(() => allocate(m('10'), ['0', '0'])).toThrow(AllocationError);
    expect(() => allocate(m('10'), ['-1', '2'])).toThrow(AllocationError);
    expect(() => allocate(m('10.005'), ['1'])).toThrow(UnroundedMoneyError);
  });
});

describe('formatMoney', () => {
  it('formats en-CA with grouping', () => {
    expect(formatMoney(m('0'))).toBe('$0.00');
    expect(formatMoney(m('1234.5'))).toBe('$1,234.50');
    expect(formatMoney(m('1234567.89'))).toBe('$1,234,567.89');
    expect(formatMoney(m('1234'), { symbol: false })).toBe('1,234.00');
  });
  it('uses a true minus or parentheses for negatives', () => {
    expect(formatMoney(m('-1234.5'))).toBe('−$1,234.50');
    expect(formatMoney(m('-1234.5'), { negative: 'parentheses' })).toBe('($1,234.50)');
    expect(formatMoney(m('-0.004').round(RoundingPolicy.HALF_UP_CENTS))).toBe('$0.00');
  });
  it('formats fr-CA', () => {
    expect(formatMoney(m('1234567.89'), { locale: 'fr-CA' })).toBe('1 234 567,89 $');
    expect(formatMoney(m('-12.3'), { locale: 'fr-CA' })).toBe('−12,30 $');
  });
  it('refuses to format an unrounded value', () => {
    expect(() => formatMoney(m('1').dividedBy('3'))).toThrow(UnroundedMoneyError);
  });
  it('is exact for very large amounts', () => {
    expect(formatMoney(m('9007199254740993.01'))).toBe('$9,007,199,254,740,993.01');
  });
});
