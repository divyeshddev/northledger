import { createTimeEntrySchema, expenseSchema, mileageLogSchema } from '@northledger/validation';

/** Turns what a person typed on a screen into the body the server expects, or one plain-language message. Pure, so it is unit tested. */
export type Built<T> = { ok: true; body: T } | { ok: false; message: string };

const FALLBACK = 'Check the details.';

function result<T>(
  r: { success: true; data: T } | { success: false; error: { issues: { message: string }[] } },
): Built<T> {
  return r.success
    ? { ok: true, body: r.data }
    : { ok: false, message: r.error.issues[0]?.message ?? FALLBACK };
}

export function buildTimeEntry(f: { contractId: string; date: string; quantity: string }) {
  return result(
    createTimeEntrySchema.safeParse({
      contractId: f.contractId,
      date: f.date,
      quantity: f.quantity,
      unit: 'hours',
      billable: true,
    }),
  );
}

export function buildMileage(f: {
  vehicleId: string;
  date: string;
  start: string;
  end: string;
  business: string;
  purpose: string;
}) {
  return result(
    mileageLogSchema.safeParse({
      vehicleId: f.vehicleId,
      logDate: f.date,
      odometerStart: f.start,
      odometerEnd: f.end,
      businessKm: f.business,
      purpose: f.purpose,
      source: 'manual',
    }),
  );
}

/** The corporation pays from a bank account. GST/HST is only claimed when an amount of tax was entered. */
export function buildExpense(f: {
  date: string;
  description: string;
  categoryId: string;
  bankId: string;
  amount: string;
  tax: string;
}) {
  return result(
    expenseSchema.safeParse({
      expenseDate: f.date,
      description: f.description,
      categoryId: f.categoryId,
      amountBeforeTax: f.amount,
      taxAmount: f.tax,
      taxCode: Number(f.tax) > 0 ? 'gst_hst' : 'none',
      paidByType: 'bank_account',
      paidByBankAccountId: f.bankId,
    }),
  );
}
