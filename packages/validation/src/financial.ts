import { z } from 'zod';
import { uuid } from './tenancy';
import { moneyAmount } from './business';

/**
 * Schemas for the Phase 4 financial workflows (invoices, payments, credit notes, expenses, shareholder loan, accounts).
 * Shared by the web forms, the /api/v1 handlers and the mobile app. The client sends RAW inputs (quantities, prices, rates it
 * chose); the server computes every total with packages/domain and the database re-checks them. Money and percentages are
 * decimal STRINGS; dates are YYYY-MM-DD. All objects are strict: an unknown key is a 400.
 */
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine((v) => {
    const [y, m, d] = v.split('-').map(Number) as [number, number, number];
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }, 'That is not a real date.');
const positiveMoney = moneyAmount.refine(
  (v) => Number(v) > 0,
  'Enter an amount greater than zero.',
);
const quantity = z
  .string()
  .trim()
  .regex(/^\d{1,8}(\.\d{1,4})?$/, 'Enter a quantity such as 2.5 (at most four decimal places).')
  .refine((v) => Number(v) > 0, 'Enter a quantity greater than zero.');
const percent = z
  .string()
  .trim()
  .regex(/^\d{1,3}(\.\d{1,4})?$/, 'Enter a percentage from 0 to 100.')
  .refine((v) => Number(v) <= 100, 'Enter a percentage from 0 to 100.');
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional();
const text = (what: string, max: number) =>
  z.string().trim().min(1, `Enter the ${what}.`).max(max, `The ${what} is too long.`);
const optUuid = z
  .union([uuid, z.literal('')])
  .transform((v) => (v === '' ? null : v))
  .nullable()
  .optional();

export const TAX_CODES = ['gst_hst', 'zero_rated', 'exempt', 'none'] as const;
export const PAYMENT_METHODS = [
  'etransfer',
  'cheque',
  'cash',
  'card',
  'direct_deposit',
  'other',
] as const;
export const PAID_BY_TYPES = ['bank_account', 'shareholder', 'unpaid'] as const;
export const LOAN_ACTIONS = ['put_in', 'took_out', 'personal_spend'] as const;

export const documentLineSchema = z
  .object({
    description: text('line description', 500),
    quantity,
    unitPrice: moneyAmount,
    taxCode: z.enum(TAX_CODES),
    revenueAccountId: optUuid,
    timeEntryIds: z.array(uuid).max(500).optional(),
  })
  .strict();

export const invoiceDraftSchema = z
  .object({
    clientId: uuid,
    contractId: optUuid,
    issueDate: isoDate,
    dueDate: isoDate.optional(),
    servicePeriodStart: isoDate.nullable().optional(),
    servicePeriodEnd: isoDate.nullable().optional(),
    paymentTermsDays: z.number().int().min(0).max(365).optional(),
    notes: optText(2000),
    lines: z.array(documentLineSchema).max(200),
    clientRequestId: uuid.optional(),
    expectedRowVersion: z.number().int().min(1).optional(),
  })
  .strict();
export type InvoiceDraftInput = z.infer<typeof invoiceDraftSchema>;

export const addUnbilledTimeSchema = z
  .object({ contractId: uuid.optional(), through: isoDate.optional() })
  .strict();

export const creditNoteDraftSchema = z
  .object({
    invoiceId: uuid,
    issueDate: isoDate,
    reason: text('reason', 500),
    lines: z.array(documentLineSchema).min(1).max(200),
    clientRequestId: uuid.optional(),
    expectedRowVersion: z.number().int().min(1).optional(),
  })
  .strict();

export const issueSchema = z
  .object({ expectedRowVersion: z.number().int().min(1).optional() })
  .strict();
export const voidSchema = z
  .object({
    voidDate: isoDate,
    reason: z.string().trim().min(5, 'Give a reason of at least 5 characters.').max(500),
  })
  .strict();

export const paymentSchema = z
  .object({
    clientId: uuid,
    bankAccountId: uuid,
    paymentDate: isoDate,
    amount: positiveMoney,
    method: z.enum(PAYMENT_METHODS),
    reference: optText(100),
    notes: optText(500),
    clientRequestId: uuid,
    allocations: z
      .array(z.object({ invoiceId: uuid, amount: positiveMoney }).strict())
      .max(100)
      .default([]),
  })
  .strict();
export const allocatePaymentSchema = z
  .object({ invoiceId: uuid, amount: positiveMoney, allocatedOn: isoDate, clientRequestId: uuid })
  .strict();
export const applyCreditSchema = allocatePaymentSchema.extend({}).strict();

export const writeOffSchema = z
  .object({
    amount: positiveMoney,
    writtenOffOn: isoDate,
    reason: z.string().trim().min(5, 'Give a reason of at least 5 characters.').max(500),
    clientRequestId: uuid,
  })
  .strict();
export const refundSchema = z
  .object({
    paymentId: uuid.optional(),
    creditNoteId: uuid.optional(),
    bankAccountId: uuid,
    refundDate: isoDate,
    amount: positiveMoney,
    method: z.enum(PAYMENT_METHODS),
    reference: optText(100),
    notes: optText(500),
    clientRequestId: uuid,
  })
  .strict()
  .refine((v) => !!v.paymentId !== !!v.creditNoteId, {
    path: ['paymentId'],
    message: 'Choose either a payment or a credit note to refund.',
  });

export const expenseSchema = z
  .object({
    supplierId: optUuid,
    supplierReference: optText(100),
    expenseDate: isoDate,
    description: text('description', 500),
    categoryId: uuid,
    amountBeforeTax: moneyAmount,
    taxAmount: moneyAmount.default('0.00'),
    taxCode: z.enum(TAX_CODES).default('none'),
    itcEligiblePercentage: percent.optional(),
    businessUsePercentage: percent.default('100'),
    deductiblePercentage: percent.optional(),
    classification: z.enum(['operating', 'capital']).default('operating'),
    personalShareTreatment: z
      .enum(['charge_shareholder', 'corporation_bears_review'])
      .default('charge_shareholder'),
    paidByType: z.enum(PAID_BY_TYPES),
    paidByBankAccountId: optUuid,
    paidByShareholderId: optUuid,
    chargedShareholderId: optUuid,
    notes: optText(2000),
    clientId: optUuid,
    contractId: optUuid,
    vehicleId: optUuid,
    clientRequestId: uuid.optional(),
    expectedRowVersion: z.number().int().min(1).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.paidByType === 'bank_account' && !v.paidByBankAccountId)
      ctx.addIssue({
        code: 'custom',
        path: ['paidByBankAccountId'],
        message: 'Choose the bank or card account.',
      });
    if (v.paidByType === 'shareholder' && !v.paidByShareholderId)
      ctx.addIssue({
        code: 'custom',
        path: ['paidByShareholderId'],
        message: 'Choose the shareholder who paid.',
      });
  });
export type ExpenseInput = z.infer<typeof expenseSchema>;

export const payExpenseSchema = z
  .object({
    bankAccountId: uuid,
    paymentDate: isoDate,
    amount: positiveMoney,
    reference: optText(100),
    clientRequestId: uuid,
  })
  .strict();
export const reviewExpenseSchema = z
  .object({ reviewStatus: z.enum(['reviewed', 'review_required']) })
  .strict();

export const loanActionSchema = z
  .object({
    shareholderId: uuid,
    action: z.enum(LOAN_ACTIONS),
    transactionDate: isoDate,
    bankAccountId: uuid,
    amount: positiveMoney,
    memo: optText(200),
    clientRequestId: uuid,
  })
  .strict();
export const transferSchema = z
  .object({
    transferDate: isoDate,
    fromAccountId: uuid,
    toAccountId: uuid,
    amount: positiveMoney,
    memo: optText(200),
    clientRequestId: uuid,
  })
  .strict();
export const otherIncomeSchema = z
  .object({
    receivedDate: isoDate,
    bankAccountId: uuid,
    description: text('description', 500),
    amount: positiveMoney,
    taxAmount: moneyAmount.default('0.00'),
    clientRequestId: uuid,
  })
  .strict();

export const accountCreateSchema = z
  .object({
    code: z
      .string()
      .trim()
      .regex(/^\d{4,6}$/, 'Use a 4 to 6 digit account number.'),
    name: text('account name', 120),
    accountType: z.enum(['asset', 'liability', 'equity', 'revenue', 'expense']),
    gifiCode: z
      .string()
      .trim()
      .regex(/^\d{4}$/, 'A GIFI code has four digits.')
      .nullable()
      .optional(),
  })
  .strict();
export const accountUpdateSchema = z
  .object({
    name: text('account name', 120),
    isActive: z.boolean(),
    gifiCode: z
      .string()
      .trim()
      .regex(/^\d{4}$/)
      .nullable()
      .optional(),
  })
  .strict();
export const categorySchema = z
  .object({
    name: text('category name', 100),
    groupName: text('group', 60),
    ledgerAccountId: uuid,
    isMeal: z.boolean().default(false),
    defaultClassification: z.enum(['operating', 'capital']).default('operating'),
    status: z.enum(['active', 'archived']).default('active'),
  })
  .strict();
export const bulkCategorizeSchema = z
  .object({
    categoryId: uuid,
    expenseIds: z.array(uuid).min(1, 'Choose at least one expense.').max(200),
  })
  .strict();
export const adjustmentSchema = z
  .object({
    requestId: uuid,
    entryDate: isoDate,
    description: z
      .string()
      .trim()
      .min(5, 'Describe the adjustment (at least 5 characters).')
      .max(500),
    lines: z
      .array(
        z
          .object({
            accountId: uuid,
            debit: moneyAmount.optional(),
            credit: moneyAmount.optional(),
            memo: optText(500),
            shareholderId: optUuid,
          })
          .strict(),
      )
      .min(2)
      .max(100),
  })
  .strict();
export const numberingSchema = z
  .object({
    kind: z.enum(['invoice', 'credit_note']),
    prefix: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{0,12}$/, 'Use letters, digits, - or _ (at most 12).'),
    padding: z.number().int().min(1).max(10),
    includeYear: z.boolean(),
  })
  .strict();
export const taxRateQuerySchema = z
  .object({ province: z.string().regex(/^[A-Z]{2}$/), date: isoDate })
  .strict();

export const vehicleSchema = z
  .object({
    name: text('vehicle name', 100),
    make: optText(60),
    model: optText(60),
    modelYear: z.number().int().min(1950).max(2100).nullable().optional(),
    ownership: z.enum(['personal', 'corporation', 'leased', 'other']),
    ownerShareholderId: optUuid,
    purchaseDate: isoDate.nullable().optional(),
    leaseDate: isoDate.nullable().optional(),
    notes: optText(2000),
    status: z.enum(['active', 'archived']).default('active'),
  })
  .strict()
  .refine((v) => v.ownership !== 'personal' || !!v.ownerShareholderId, {
    path: ['ownerShareholderId'],
    message: 'Choose the shareholder who owns the vehicle.',
  });
const km = z
  .string()
  .trim()
  .regex(/^\d{1,8}(\.\d)?$/, 'Enter kilometres with at most one decimal.');
export const mileageLogSchema = z
  .object({
    vehicleId: uuid,
    logDate: isoDate,
    startLocation: optText(200),
    destination: optText(200),
    purpose: optText(300),
    clientId: optUuid,
    contractId: optUuid,
    odometerStart: km,
    odometerEnd: km,
    businessKm: km,
    source: z.enum(['manual', 'gps']).default('manual'),
    notes: optText(1000),
    clientRequestId: uuid.optional(),
  })
  .strict()
  .refine((v) => Number(v.odometerEnd) > Number(v.odometerStart), {
    path: ['odometerEnd'],
    message: 'The ending odometer must be greater than the start.',
  })
  .refine((v) => Number(v.businessKm) <= Number(v.odometerEnd) - Number(v.odometerStart), {
    path: ['businessKm'],
    message: 'Business kilometres cannot exceed the distance driven.',
  });
export const reimburseMileageSchema = z
  .object({ vehicleId: uuid, periodStart: isoDate, periodEnd: isoDate, clientRequestId: uuid })
  .strict()
  .refine((v) => v.periodEnd >= v.periodStart, {
    path: ['periodEnd'],
    message: 'The period must end after it starts.',
  });
export const recurringDraftsSchema = z.object({ contractId: uuid.optional() }).strict();
