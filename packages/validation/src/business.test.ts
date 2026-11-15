import { describe, expect, it } from 'vitest';
import {
  createClientSchema,
  createContractSchema,
  createShareholderWithHoldingSchema,
  createTimeEntrySchema,
  corporationProfileSchema,
  saveOpeningBalancesSchema,
  setGstRegistrationSchema,
  setPayrollSettingsSchema,
  setShareholdingSchema,
  updateClientSchema,
  updateDocumentSchema,
  updateTimeEntrySchema,
} from './business';

const id = '3f2c1c0e-9a53-4f8e-8c43-6a7f3b2f2a10';
const bad = (r: {
  success: boolean;
  error?: { issues: { path: PropertyKey[]; message: string }[] };
}) => (r.success ? [] : r.error!.issues.map((i) => i.path.join('.')));

describe('clients', () => {
  it('accepts a minimal client and fills the defaults', () => {
    const r = createClientSchema.parse({ name: ' Acme ' });
    expect(r).toMatchObject({
      name: 'Acme',
      paymentTermsDays: 30,
      currency: 'CAD',
      billingCountry: 'CA',
      isNonResident: false,
    });
  });
  it('turns blank optional text into null and rejects a bad email, website and terms', () => {
    expect(createClientSchema.parse({ name: 'A', email: '', phone: ' ' }).email).toBeNull();
    expect(createClientSchema.parse({ name: 'A', email: '', phone: ' ' }).phone).toBeNull();
    expect(bad(createClientSchema.safeParse({ name: 'A', email: 'nope' }))).toContain('email');
    expect(
      bad(createClientSchema.safeParse({ name: 'A', website: 'javascript:alert(1)' })),
    ).toContain('website');
    expect(bad(createClientSchema.safeParse({ name: 'A', paymentTermsDays: 400 }))).toContain(
      'paymentTermsDays',
    );
    expect(bad(createClientSchema.safeParse({ name: '' }))).toContain('name');
  });
  it('refuses unknown keys on update and an empty patch', () => {
    expect(updateClientSchema.safeParse({}).success).toBe(false);
    expect(updateClientSchema.safeParse({ corporationId: id }).success).toBe(false);
    expect(updateClientSchema.safeParse({ notes: 'x' }).success).toBe(true);
  });
});

describe('contracts', () => {
  const ok = {
    clientId: id,
    contractNumber: 'C-1',
    title: 'Work',
    contractType: 'hourly',
    billingModel: 'time_hours',
    hourlyRate: '150.00',
  };
  it('applies the shared domain rules', () => {
    expect(createContractSchema.safeParse(ok).success).toBe(true);
    expect(bad(createContractSchema.safeParse({ ...ok, hourlyRate: undefined }))).toContain(
      'hourlyRate',
    );
    expect(bad(createContractSchema.safeParse({ ...ok, contractType: 'fixed' }))).toContain(
      'billingModel',
    );
    expect(
      bad(
        createContractSchema.safeParse({ ...ok, startDate: '2026-02-01', endDate: '2026-01-01' }),
      ),
    ).toContain('endDate');
  });
  it('takes money as decimal strings only', () => {
    expect(createContractSchema.safeParse({ ...ok, hourlyRate: 150 }).success).toBe(false);
    expect(createContractSchema.safeParse({ ...ok, hourlyRate: '150.005' }).success).toBe(false);
    expect(createContractSchema.safeParse({ ...ok, hourlyRate: '-1' }).success).toBe(false);
    expect(createContractSchema.safeParse({ ...ok, hourlyRate: '1e3' }).success).toBe(false);
  });
  it('rejects an impossible date', () => {
    expect(bad(createContractSchema.safeParse({ ...ok, startDate: '2026-02-30' }))).toContain(
      'startDate',
    );
  });
});

describe('time entries', () => {
  const ok = { contractId: id, date: '2026-11-02', quantity: '7.5', unit: 'hours' };
  it('checks quantity with the same function as the database rule', () => {
    expect(createTimeEntrySchema.parse(ok).billable).toBe(true);
    expect(bad(createTimeEntrySchema.safeParse({ ...ok, quantity: '25' }))).toContain('quantity');
    expect(
      bad(createTimeEntrySchema.safeParse({ ...ok, quantity: '1.5', unit: 'days' })),
    ).toContain('quantity');
    expect(bad(createTimeEntrySchema.safeParse({ ...ok, quantity: 7.5 }))).toContain('quantity');
    expect(bad(createTimeEntrySchema.safeParse({ ...ok, date: '2026-13-01' }))).toContain('date');
  });
  it('lets a patch change one field', () => {
    expect(updateTimeEntrySchema.safeParse({ description: 'x' }).success).toBe(true);
    expect(updateTimeEntrySchema.safeParse({ quantity: '30' }).success).toBe(false);
    expect(updateTimeEntrySchema.safeParse({ status: 'invoiced' }).success).toBe(false);
  });
});

describe('GST/HST, payroll and shareholdings', () => {
  it('requires a number and a frequency when registered, and normalises the number', () => {
    expect(
      bad(setGstRegistrationSchema.safeParse({ registered: true, effectiveFrom: '2026-01-01' })),
    ).toEqual(['gstHstNumber', 'filingFrequency']);
    const r = setGstRegistrationSchema.parse({
      registered: true,
      gstHstNumber: '123456789rt0001',
      filingFrequency: 'monthly',
      effectiveFrom: '2026-01-01',
    });
    expect(r.gstHstNumber).toBe('123456789RT0001');
    expect(
      setGstRegistrationSchema.safeParse({
        registered: true,
        gstHstNumber: '123',
        filingFrequency: 'monthly',
        effectiveFrom: '2026-01-01',
      }).success,
    ).toBe(false);
    expect(
      setGstRegistrationSchema.safeParse({ registered: false, effectiveFrom: '2026-01-01' })
        .success,
    ).toBe(true);
  });
  it('allows a remitter type only for a registered payroll account', () => {
    expect(
      setPayrollSettingsSchema.safeParse({
        payrollAccountStatus: 'registered',
        remitterType: 'quarterly',
        effectiveFrom: '2026-01-01',
      }).success,
    ).toBe(true);
    expect(
      setPayrollSettingsSchema.safeParse({
        payrollAccountStatus: 'not_registered',
        remitterType: 'quarterly',
        effectiveFrom: '2026-01-01',
      }).success,
    ).toBe(false);
  });
  it('validates percentages as decimals with four places', () => {
    const base = { shareClass: 'Common', effectiveFrom: '2026-01-01' };
    expect(
      setShareholdingSchema.safeParse({ ...base, ownershipPercentage: '33.3333' }).success,
    ).toBe(true);
    expect(setShareholdingSchema.safeParse({ ...base, ownershipPercentage: '100' }).success).toBe(
      true,
    );
    for (const v of ['0', '100.01', '-5', '33.33333', 'abc', ''])
      expect(setShareholdingSchema.safeParse({ ...base, ownershipPercentage: v }).success, v).toBe(
        false,
      );
    expect(
      createShareholderWithHoldingSchema.safeParse({
        name: 'Sam',
        holding: { ...base, ownershipPercentage: '150' },
      }).success,
    ).toBe(false);
  });
});

describe('opening balances, documents and the corporation profile', () => {
  const line = { lineType: 'bank_balance', amount: '10.00', bankAccountId: id };
  it('ties line types to their account or shareholder', () => {
    expect(
      saveOpeningBalancesSchema.safeParse({ asOfDate: '2026-01-01', lines: [line] }).success,
    ).toBe(true);
    expect(
      saveOpeningBalancesSchema.safeParse({
        asOfDate: '2026-01-01',
        lines: [{ lineType: 'bank_balance', amount: '10' }],
      }).success,
    ).toBe(false);
    expect(
      saveOpeningBalancesSchema.safeParse({
        asOfDate: '2026-01-01',
        lines: [{ lineType: 'receivables', amount: '10', bankAccountId: id }],
      }).success,
    ).toBe(false);
    expect(
      saveOpeningBalancesSchema.safeParse({
        asOfDate: '2026-01-01',
        lines: [{ lineType: 'shareholder_loan_owed_to_shareholder', amount: '5' }],
      }).success,
    ).toBe(false);
    expect(
      saveOpeningBalancesSchema.safeParse({
        asOfDate: '2026-01-01',
        lines: [{ ...line, amount: '-1' }],
      }).success,
    ).toBe(false);
    expect(
      saveOpeningBalancesSchema.parse({ asOfDate: '2026-01-01', lines: [] }).deferredToAccountant,
    ).toBe(false);
  });
  it('normalises tags and refuses what the database would refuse', () => {
    expect(updateDocumentSchema.parse({ tags: [' Policy ', 'policy'] }).tags).toEqual(['policy']);
    expect(updateDocumentSchema.safeParse({ tags: ['bad,tag'] }).success).toBe(false);
    expect(updateDocumentSchema.safeParse({ fileName: 'a/b.pdf' }).success).toBe(false);
    expect(updateDocumentSchema.safeParse({ status: 'available' }).success).toBe(false);
    expect(updateDocumentSchema.safeParse({ documentType: 'secret' }).success).toBe(false);
  });
  it('accepts profile fields and refuses unknown or empty patches', () => {
    expect(corporationProfileSchema.parse({ city: ' Toronto ', website: '' }).website).toBeNull();
    expect(corporationProfileSchema.safeParse({ legalName: 'X' }).success).toBe(false);
    expect(corporationProfileSchema.safeParse({}).success).toBe(false);
    expect(corporationProfileSchema.safeParse({ reportingPreference: 'weekly' }).success).toBe(
      false,
    );
  });
});
