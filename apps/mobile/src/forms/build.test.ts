import { describe, expect, it } from 'vitest';
import { buildExpense, buildMileage, buildTimeEntry } from './build';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('time entry form', () => {
  it('accepts hours for a contract and marks them billable', () => {
    const r = buildTimeEntry({ contractId: id(1), date: '2026-11-02', quantity: '7.5' });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.body).toMatchObject({ contractId: id(1), unit: 'hours', billable: true });
  });
  it('refuses a missing contract or nonsense hours with a plain message', () => {
    for (const f of [
      { contractId: '', date: '2026-11-02', quantity: '2' },
      { contractId: id(1), date: '2026-11-02', quantity: 'abc' },
      { contractId: id(1), date: 'yesterday', quantity: '2' },
    ]) {
      const r = buildTimeEntry(f);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.message.length).toBeGreaterThan(0);
    }
  });
});

describe('trip form', () => {
  const ok = {
    vehicleId: id(2),
    date: '2026-11-03',
    start: '1000',
    end: '1042',
    business: '40',
    purpose: 'Client site',
  };
  it('builds a manual mileage log', () => {
    const r = buildMileage(ok);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.body.source).toBe('manual');
  });
  it('refuses a trip with no vehicle or an end odometer below the start', () => {
    expect(buildMileage({ ...ok, end: '900' }).ok).toBe(false);
    expect(buildMileage({ ...ok, vehicleId: '' }).ok).toBe(false);
  });
});

describe('expense form', () => {
  const ok = {
    date: '2026-11-04',
    description: 'Laptop stand',
    categoryId: id(3),
    bankId: id(4),
    amount: '100.00',
    tax: '13.00',
  };
  it('claims GST/HST only when tax was entered', () => {
    const a = buildExpense(ok);
    const b = buildExpense({ ...ok, tax: '0.00' });
    expect(a.ok && a.body.taxCode).toBe('gst_hst');
    expect(b.ok && b.body.taxCode).toBe('none');
  });
  it('keeps the amounts as text so no float touches a money figure', () => {
    const r = buildExpense(ok);
    expect(r.ok && typeof r.body.amountBeforeTax).toBe('string');
  });
  it('refuses a missing description, category or bank account', () => {
    for (const k of ['description', 'categoryId', 'bankId'] as const)
      expect(buildExpense({ ...ok, [k]: '' }).ok).toBe(false);
  });
});
