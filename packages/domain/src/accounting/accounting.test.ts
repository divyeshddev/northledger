import { describe, expect, it } from 'vitest';
import { computeDocument, dueDate, invoiceBalance, lineTotal } from './document';
import { restrictedItcPercent, splitExpense } from './expense';

describe('line totals (LINE_TOTAL, HALF_UP_CENTS)', () => {
  it('rounds half up at the cent', () => {
    expect(lineTotal('1.5', '0.35').toString()).toBe('0.53'); // 0.525
    expect(lineTotal('12', '100.00').toString()).toBe('1200.00');
    expect(lineTotal('0.3333', '10.00').toString()).toBe('3.33');
  });
});

describe('computeDocument (TAX_GROUP then TAX_ALLOCATION)', () => {
  it('golden: one Ontario line at 13%', () => {
    const d = computeDocument(
      [{ description: 'x', quantity: '12', unitPrice: '100.00', taxCode: 'gst_hst' }],
      '13',
    );
    expect(d).toMatchObject({ subtotal: '1200.00', taxTotal: '156.00', total: '1356.00' });
  });
  it('tax is computed on the group, not per line, and the lines add up exactly', () => {
    const d = computeDocument(
      [
        { description: 'a', quantity: '1', unitPrice: '0.33', taxCode: 'gst_hst' },
        { description: 'b', quantity: '1', unitPrice: '0.33', taxCode: 'gst_hst' },
        { description: 'c', quantity: '1', unitPrice: '0.33', taxCode: 'gst_hst' },
      ],
      '13',
    );
    // group base 0.99 x 13% = 0.1287 -> 0.13; per-line rounding would give 0.04 x 3 = 0.12
    expect(d.taxTotal).toBe('0.13');
    expect(d.lines.reduce((s, l) => s + Number(l.taxAmount) * 100, 0)).toBe(13);
  });
  it('zero-rated and exempt lines carry no tax; mixed documents tax only the taxable lines', () => {
    const d = computeDocument(
      [
        { description: 'a', quantity: '1', unitPrice: '100.00', taxCode: 'gst_hst' },
        { description: 'b', quantity: '1', unitPrice: '50.00', taxCode: 'zero_rated' },
        { description: 'c', quantity: '1', unitPrice: '25.00', taxCode: 'exempt' },
      ],
      '5',
    );
    expect(d.taxTotal).toBe('5.00');
    expect(d.lines.map((l) => l.taxAmount)).toEqual(['5.00', '0.00', '0.00']);
    expect(d.total).toBe('180.00');
  });
  it('refuses to silently charge nothing when a taxable line has no rate', () => {
    expect(() =>
      computeDocument(
        [{ description: 'a', quantity: '1', unitPrice: '1.00', taxCode: 'gst_hst' }],
        null,
      ),
    ).toThrow(RangeError);
    expect(
      computeDocument(
        [{ description: 'a', quantity: '1', unitPrice: '1.00', taxCode: 'none' }],
        null,
      ).total,
    ).toBe('1.00');
  });
  it('never produces floating point drift on large amounts', () => {
    const d = computeDocument(
      [{ description: 'a', quantity: '1', unitPrice: '9999999999999.99', taxCode: 'gst_hst' }],
      '15',
    );
    expect(d.taxTotal).toBe('1500000000000.00'); // exact 1499999999999.9985, half up to the cent
  });
});

describe('invoice helpers', () => {
  it('balance and due date', () => {
    expect(invoiceBalance('1356.00', '500.00', '0.00')).toBe('856.00');
    expect(() => invoiceBalance('10.00', '11.00', '0.00')).toThrow(RangeError);
    expect(dueDate('2026-12-15', 30)).toBe('2027-01-14');
  });
});

describe('splitExpense (ACCOUNTING-MODEL §3.2)', () => {
  const base = {
    totalAmount: '113.00',
    taxAmount: '13.00',
    itcEligiblePercent: '100',
    itcAllowed: true,
  };
  it('100% business: tax is an ITC, not an expense', () => {
    expect(splitExpense({ ...base, businessUsePercent: '100' })).toEqual({
      expenseAmount: '100.00',
      itcAmount: '13.00',
      personalAmount: '0.00',
    });
  });
  it('50% business: only the business share reaches the expense and the ITC', () => {
    expect(splitExpense({ ...base, businessUsePercent: '50' })).toEqual({
      expenseAmount: '50.00',
      itcAmount: '6.50',
      personalAmount: '56.50',
    });
  });
  it('the three parts always add up to the total, for every percentage', () => {
    for (let p = 0; p <= 100; p += 7) {
      const s = splitExpense({
        ...base,
        totalAmount: '99.99',
        taxAmount: '11.50',
        businessUsePercent: String(p),
      });
      const sum =
        Number(s.expenseAmount) * 100 + Number(s.itcAmount) * 100 + Number(s.personalAmount) * 100;
      expect(Math.round(sum)).toBe(9999);
    }
  });
  it('no ITC when not allowed (unregistered, Quick Method operating expense)', () => {
    expect(splitExpense({ ...base, businessUsePercent: '100', itcAllowed: false })).toEqual({
      expenseAmount: '113.00',
      itcAmount: '0.00',
      personalAmount: '0.00',
    });
  });
  it('meals: restricted percentage from the rule', () => {
    expect(restrictedItcPercent('100', '50')).toBe('50');
    expect(restrictedItcPercent('25', '50')).toBe('25');
    expect(restrictedItcPercent('100', null)).toBe('100');
    expect(
      splitExpense({ ...base, businessUsePercent: '100', itcEligiblePercent: '50' }).itcAmount,
    ).toBe('6.50');
  });
});
