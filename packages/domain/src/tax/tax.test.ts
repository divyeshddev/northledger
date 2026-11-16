import { describe, expect, it } from 'vitest';
import { Money } from '../money';
import {
  buildGstHstFiling,
  buildGstHstPayment,
  buildWorksheet,
  estimateQuickMethod,
  parseTaxCode,
  pickRate,
  quickMethodLimitAdvisory,
  smallSupplierAdvisory,
  type QuickInputs,
  type WorksheetFigures,
} from './gst-hst';
import type { PostingLine } from '../accounting/rules';

const rates = [
  { rateColumn: 2, applicableRate: '13', remittancePercent: '8.8' },
  { rateColumn: 2, applicableRate: '5', remittancePercent: '1.8' },
  { rateColumn: 2, applicableRate: '14', remittancePercent: '9.6' },
];
const quick = (over: Partial<QuickInputs> = {}): QuickInputs => ({
  rateColumn: 2,
  rates,
  creditPercent: '1',
  creditCap: '30000',
  ...over,
});
const figs = (over: Partial<WorksheetFigures> = {}): WorksheetFigures => ({
  taxCollected: '1300.00',
  itcClaimed: '0.00',
  salesTotal: '10000.00',
  restrictedInputTax: '0.00',
  revenueByCode: [{ taxCode: 'gst_hst:ON:13', amount: '10000.00' }],
  taxByCode: [{ taxCode: 'gst_hst:ON:13', amount: '1300.00' }],
  lateCorrectionLines: 0,
  quickTaxableBefore: '0.00',
  ...over,
});

function sums(lines: PostingLine[]) {
  let dr = Money.zero();
  let cr = Money.zero();
  for (const l of lines) {
    if (l.debit) dr = dr.add(Money.parse(l.debit));
    if (l.credit) cr = cr.add(Money.parse(l.credit));
  }
  return { dr, cr };
}

describe('rate lookup by effective date', () => {
  const ns = [
    { scope: 'NS', value: '15', effectiveFrom: '2010-07-01', effectiveTo: '2025-03-31' },
    { scope: 'NS', value: '14', effectiveFrom: '2025-04-01', effectiveTo: null },
    { scope: 'ON', value: '13', effectiveFrom: '2010-07-01', effectiveTo: null },
  ];
  it('changes only documents on or after the effective date', () => {
    expect(pickRate(ns, 'NS', '2025-03-31')).toBe('15');
    expect(pickRate(ns, 'NS', '2025-04-01')).toBe('14');
    expect(pickRate(ns, 'ON', '2025-03-31')).toBe('13');
    expect(pickRate(ns, 'ON', '2025-04-01')).toBe('13');
  });
  it('returns null when no rate is in force', () => {
    expect(pickRate(ns, 'ON', '2010-06-30')).toBeNull();
    expect(pickRate(ns, 'AB', '2025-04-01')).toBeNull();
  });
});

describe('tax code parsing', () => {
  it('reads jurisdiction and rate', () => {
    expect(parseTaxCode('gst_hst:ON:13')).toEqual({ jurisdiction: 'ON', rate: '13' });
    expect(parseTaxCode('zero_rated')).toBeNull();
    expect(parseTaxCode('gst_hst')).toBeNull();
  });
});

describe('Quick Method estimate', () => {
  it('applies the rate to tax-included revenue and the 1% credit', () => {
    const q = estimateQuickMethod(figs(), quick());
    expect(q.taxIncludedTotal).toBe('11300.00');
    expect(q.groups[0]?.remittance).toBe('994.40'); // 11300 x 8.8%
    expect(q.credit).toBe('113.00'); // 1% of 11300
    expect(q.estimatedRemittance).toBe('881.40');
  });
  it('limits the credit to what is left of the $30,000 in the fiscal year', () => {
    const q = estimateQuickMethod(figs({ quickTaxableBefore: '29000.00' }), quick());
    expect(q.creditBase).toBe('1000.00');
    expect(q.credit).toBe('10.00');
    expect(estimateQuickMethod(figs({ quickTaxableBefore: '30000.00' }), quick()).credit).toBe(
      '0.00',
    );
    expect(estimateQuickMethod(figs({ quickTaxableBefore: '45000.00' }), quick()).credit).toBe(
      '0.00',
    );
  });
  it('rounds each rate group half up to the cent', () => {
    // 100.05 x 8.8% = 8.8044 -> 8.80 ; 100.06 x 8.8% = 8.80528 -> 8.81
    const a = estimateQuickMethod(
      figs({
        revenueByCode: [{ taxCode: 'gst_hst:ON:13', amount: '88.55' }],
        taxByCode: [{ taxCode: 'gst_hst:ON:13', amount: '11.51' }],
      }),
      quick(),
    );
    expect(a.groups[0]?.remittance).toBe('8.81');
  });
  it('handles supplies at different rates in the same period', () => {
    const f = figs({
      revenueByCode: [
        { taxCode: 'gst_hst:ON:13', amount: '1000.00' },
        { taxCode: 'gst_hst:AB:5', amount: '1000.00' },
      ],
      taxByCode: [
        { taxCode: 'gst_hst:ON:13', amount: '130.00' },
        { taxCode: 'gst_hst:AB:5', amount: '50.00' },
      ],
    });
    const q = estimateQuickMethod(f, quick());
    expect(q.groups.map((g) => g.remittance)).toEqual(['18.90', '99.44']);
  });
  it('ignores zero-rated and exempt revenue', () => {
    const f = figs({
      revenueByCode: [{ taxCode: 'zero_rated', amount: '5000.00' }],
      taxByCode: [],
      taxCollected: '0.00',
    });
    const q = estimateQuickMethod(f, quick());
    expect(q.taxIncludedTotal).toBe('0.00');
    expect(q.estimatedRemittance).toBe('0.00');
  });
  it('says it is unavailable rather than guessing when a rate or column is missing', () => {
    expect(estimateQuickMethod(figs(), quick({ rateColumn: null })).available).toBe(false);
    const noRate = estimateQuickMethod(
      figs({ revenueByCode: [{ taxCode: 'gst_hst:ON:15', amount: '100.00' }], taxByCode: [] }),
      quick(),
    );
    expect(noRate.available).toBe(false);
    expect(noRate.estimatedRemittance).toBeNull();
  });
});

describe('Quick Method estimate for every column of the services table (RC4058 Rev. 25 as seeded)', () => {
  // rows are the applicable rate, columns are the supplier's column: 1 = GST 5%, 2 = HST 13%, 3 = HST 14%, 4 = HST 15%
  const table: Record<number, Record<string, string>> = {
    1: { '5': '3.6', '13': '10.5', '14': '11.3', '15': '12.0' },
    2: { '5': '1.8', '13': '8.8', '14': '9.6', '15': '10.4' },
    3: { '5': '1.6', '13': '8.6', '14': '9.4', '15': '10.2' },
    4: { '5': '1.4', '13': '8.4', '14': '9.2', '15': '10.0' },
  };
  const all = Object.entries(table).flatMap(([col, rows]) =>
    Object.entries(rows).map(([rate, pct]) => ({
      rateColumn: Number(col),
      applicableRate: rate,
      remittancePercent: pct,
    })),
  );
  for (const col of [1, 2, 3, 4]) {
    it(`column ${col}: 1,000.00 of tax-included revenue at each applicable rate`, () => {
      for (const rate of ['5', '13', '14', '15']) {
        const f = figs({
          revenueByCode: [{ taxCode: `gst_hst:XX:${rate}`.replace('XX', 'ON'), amount: '800.00' }],
          taxByCode: [{ taxCode: `gst_hst:ON:${rate}`, amount: '200.00' }],
        });
        const q = estimateQuickMethod(f, quick({ rateColumn: col, rates: all }));
        expect(q.groups[0]?.remittance).toBe((Number(table[col]![rate]) * 10).toFixed(2));
      }
    });
  }
});

describe('worksheet', () => {
  const base = {
    provinceLabel: 'Ontario',
    taxYear: 2026,
    calculatedAt: '2026-11-15T12:00:00Z',
    ruleVersions: [],
  };
  it('regular method: collected less credits, with the estimate block', () => {
    const w = buildWorksheet({
      ...base,
      method: 'regular',
      figures: figs({ itcClaimed: '200.00' }),
    });
    expect(w.estimatedNetTax).toBe('1100.00');
    expect(w.estimate.isEstimate).toBe(true);
    expect(w.estimate.cpaValidated).toBe(false);
    expect(w.estimate.statement).toMatch(/estimate/i);
    expect(w.estimate.jurisdiction).toBe('Ontario');
  });
  it('quick method: estimated remittance less capital credits', () => {
    const w = buildWorksheet({
      ...base,
      method: 'quick',
      figures: figs({ itcClaimed: '50.00' }),
      quick: quick(),
    });
    expect(w.estimatedNetTax).toBe('831.40');
  });
});

describe('R13 filing lines always balance', () => {
  const cases: [string, Parameters<typeof buildGstHstFiling>[0]][] = [
    ['regular, owing', { taxCollected: '1300.00', itcClaimed: '200.00', method: 'regular' }],
    ['regular, refund', { taxCollected: '100.00', itcClaimed: '400.00', method: 'regular' }],
    [
      'regular, credit notes exceed sales',
      { taxCollected: '-50.00', itcClaimed: '10.00', method: 'regular' },
    ],
    [
      'quick, owing',
      { taxCollected: '1300.00', itcClaimed: '0.00', method: 'quick', quickRemittance: '881.40' },
    ],
    [
      'quick, capital ITC larger than remittance',
      { taxCollected: '130.00', itcClaimed: '100.00', method: 'quick', quickRemittance: '88.00' },
    ],
  ];
  for (const [name, input] of cases) {
    it(name, () => {
      const { dr, cr } = sums(buildGstHstFiling(input));
      expect(dr.toString()).toBe(cr.toString());
    });
  }
  it('a nil return posts nothing', () => {
    expect(
      buildGstHstFiling({ taxCollected: '0.00', itcClaimed: '0.00', method: 'regular' }),
    ).toEqual([]);
  });
  it('regular owing: payable is credited with net tax', () => {
    const l = buildGstHstFiling({
      taxCollected: '1300.00',
      itcClaimed: '200.00',
      method: 'regular',
    });
    expect(l).toContainEqual({ systemKey: 'gst_net_payable', credit: '1100.00' });
    expect(l).toContainEqual({ systemKey: 'gst_collected', debit: '1300.00' });
  });
  it('a refund debits the payable account', () => {
    const l = buildGstHstFiling({
      taxCollected: '100.00',
      itcClaimed: '400.00',
      method: 'regular',
    });
    expect(l).toContainEqual({ systemKey: 'gst_net_payable', debit: '300.00' });
  });
  it('quick method books the retained difference as income', () => {
    const l = buildGstHstFiling({
      taxCollected: '1300.00',
      itcClaimed: '0.00',
      method: 'quick',
      quickRemittance: '881.40',
    });
    expect(l).toContainEqual({ systemKey: 'quick_method_income', credit: '418.60' });
    expect(l).toContainEqual({ systemKey: 'gst_net_payable', credit: '881.40' });
  });
  it('payments and refunds are mirror images', () => {
    expect(
      buildGstHstPayment({ kind: 'remittance', bankAccountId: 'b', amount: '5.00' })[0],
    ).toEqual({ systemKey: 'gst_net_payable', debit: '5.00' });
    expect(
      buildGstHstPayment({ kind: 'refund_received', bankAccountId: 'b', amount: '5.00' })[0],
    ).toEqual({ systemKey: 'bank:b', debit: '5.00' });
  });
});

describe('advisories are advisories', () => {
  const meta = { ruleVersions: [], calculatedAt: '2026-11-15T00:00:00Z', taxYear: 2026 };
  const q = (n: string, revenue: string) => ({ quarterStart: n, revenue, tax: '0.00' });
  it('small supplier: a single quarter above the threshold', () => {
    const a = smallSupplierAdvisory({
      ...meta,
      threshold: '30000',
      registered: false,
      quarters: [q('2026-01-01', '31000.00'), q('2026-04-01', '1000.00')],
    });
    expect(a.level).toBe('notice');
    expect(a.message).toMatch(/not a determination/);
  });
  it('small supplier: nothing for a registered corporation', () => {
    expect(
      smallSupplierAdvisory({
        ...meta,
        threshold: '30000',
        registered: true,
        quarters: [q('2026-01-01', '90000.00')],
      }).level,
    ).toBe('none');
  });
  it('small supplier: four quarters adding up', () => {
    const a = smallSupplierAdvisory({
      ...meta,
      threshold: '30000',
      registered: false,
      quarters: ['2025-10-01', '2026-01-01', '2026-04-01', '2026-07-01'].map((d) =>
        q(d, '8000.00'),
      ),
    });
    expect(a.level).toBe('notice');
    expect(a.amount).toBe('32000.00');
  });
  it('quick method limit', () => {
    expect(
      quickMethodLimitAdvisory({
        ...meta,
        limit: '400000',
        quarters: [q('2026-01-01', '500000.00')],
      }).level,
    ).toBe('notice');
    expect(
      quickMethodLimitAdvisory({
        ...meta,
        limit: '400000',
        quarters: [q('2026-01-01', '100000.00')],
      }).level,
    ).toBe('none');
  });
});
