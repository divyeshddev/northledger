import { z } from 'zod';
import { uuid } from './tenancy';
import { moneyAmount } from './business';

/**
 * Schemas for Phase 5: employees, payroll runs, remittances, dividends, GST/HST filing and payments, period locks. Shared by
 * the web forms, the /api/v1 handlers and the mobile app. All objects are strict (an unknown key is a 400). Money and
 * percentages are decimal strings; dates are YYYY-MM-DD. NO SIN, no tax slip numbers and no calculated payroll amounts exist
 * in these schemas: payroll figures are typed in by a person.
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
const money0 = moneyAmount.default('0.00');
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional();
const reason = z.string().trim().min(5, 'Give a reason of at least 5 characters.').max(500);
const optUuid = z
  .union([uuid, z.literal('')])
  .transform((v) => (v === '' ? null : v))
  .nullable()
  .optional();

export const PROVINCES = [
  'AB',
  'BC',
  'MB',
  'NB',
  'NL',
  'NS',
  'NT',
  'NU',
  'ON',
  'PE',
  'QC',
  'SK',
  'YT',
] as const;
export const EMPLOYMENT_TYPES = ['full_time', 'part_time', 'casual', 'other'] as const;
export const PAY_FREQUENCIES = ['weekly', 'biweekly', 'semi_monthly', 'monthly', 'other'] as const;
export const COMPENSATION_ARRANGEMENTS = ['salary', 'hourly', 'other'] as const;
export const EI_STATUSES = ['unreviewed', 'insurable', 'not_insurable'] as const;
export const T5_STATUSES = ['not_started', 'in_preparation', 'filed', 'not_required'] as const;

export const employeeSchema = z
  .object({
    fullName: z.string().trim().min(1, 'Enter the name.').max(200),
    email: z
      .union([z.literal(''), z.email()])
      .transform((v) => (v === '' ? null : v))
      .nullable()
      .optional(),
    employmentType: z.enum(EMPLOYMENT_TYPES).default('full_time'),
    roleTitle: optText(120),
    provinceOfEmployment: z.enum(PROVINCES),
    payFrequency: z.enum(PAY_FREQUENCIES).default('monthly'),
    compensationArrangement: z.enum(COMPENSATION_ARRANGEMENTS).default('salary'),
    startDate: isoDate.nullable().optional(),
    endDate: isoDate.nullable().optional(),
    shareholderId: optUuid,
    status: z.enum(['active', 'archived']).default('active'),
    notes: optText(2000),
  })
  .strict();

export const payrollProfileSchema = z
  .object({
    effectiveFrom: isoDate,
    annualSalary: z
      .union([moneyAmount, z.literal('')])
      .transform((v) => (v === '' ? null : v))
      .nullable()
      .optional(),
    hourlyRate: z
      .string()
      .trim()
      .regex(/^\d{1,8}(\.\d{1,4})?$/, 'Enter a rate such as 45.50.')
      .or(z.literal(''))
      .transform((v) => (v === '' ? null : v))
      .nullable()
      .optional(),
    ownershipPercentage: z
      .string()
      .trim()
      .regex(/^\d{1,3}(\.\d{1,4})?$/, 'Enter a percentage from 0 to 100.')
      .refine((v) => Number(v) <= 100, 'Enter a percentage from 0 to 100.')
      .or(z.literal(''))
      .transform((v) => (v === '' ? null : v))
      .nullable()
      .optional(),
    eiEligibilityStatus: z.enum(EI_STATUSES).default('unreviewed'),
    eiReviewReason: optText(1000),
  })
  .strict()
  .refine((v) => v.eiEligibilityStatus === 'unreviewed' || (v.eiReviewReason ?? '').length >= 5, {
    path: ['eiReviewReason'],
    message:
      'Give the reason for the EI decision (at least 5 characters). Nothing is assumed either way.',
  });

export const eiReviewSchema = z
  .object({ status: z.enum(['insurable', 'not_insurable']), reason })
  .strict();

export const payrollItemSchema = z
  .object({
    employeeId: uuid,
    grossWages: moneyAmount,
    federalTax: money0,
    provincialTax: money0,
    cpp: money0,
    cpp2: money0,
    ei: money0,
    otherDeductions: money0,
    netPay: moneyAmount,
    employerCpp: money0,
    employerEi: money0,
    employerBenefits: money0,
    notes: optText(500),
  })
  .strict();

export const payrollRunSchema = z
  .object({
    payPeriodStart: isoDate,
    payPeriodEnd: isoDate,
    paymentDate: isoDate,
    notes: optText(2000),
    items: z.array(payrollItemSchema).min(1, 'Add at least one employee line.').max(200),
    clientRequestId: uuid.optional(),
    expectedRowVersion: z.number().int().min(1).optional(),
  })
  .strict()
  .refine((v) => v.payPeriodEnd >= v.payPeriodStart, {
    path: ['payPeriodEnd'],
    message: 'The pay period cannot end before it starts.',
  });

export const approvePayrollSchema = z
  .object({ expectedRowVersion: z.number().int().min(1).optional() })
  .strict();
export const payPayrollSchema = z
  .object({
    paidOn: isoDate,
    method: z.enum(['bank_account', 'shareholder_loan']),
    bankAccountId: optUuid,
  })
  .strict()
  .refine((v) => v.method !== 'bank_account' || !!v.bankAccountId, {
    path: ['bankAccountId'],
    message: 'Choose the bank account.',
  });
export const reversePayrollSchema = z.object({ reverseDate: isoDate, reason }).strict();

export const payrollRemittanceSchema = z
  .object({
    windowStart: isoDate,
    windowEnd: isoDate,
    paymentDate: isoDate,
    bankAccountId: uuid,
    deductionsAmount: moneyAmount,
    employerAmount: moneyAmount,
    reference: optText(100),
    clientRequestId: uuid,
  })
  .strict()
  .refine((v) => Number(v.deductionsAmount) + Number(v.employerAmount) > 0, {
    path: ['deductionsAmount'],
    message: 'Enter an amount to remit.',
  });

export const dividendSchema = z
  .object({
    shareholderId: uuid,
    declarationDate: isoDate,
    paymentDate: isoDate,
    dividendType: z.enum(['eligible', 'non_eligible']),
    grossAmount: positiveMoney,
    paymentReference: optText(100),
    supportingDocumentId: optUuid,
    notes: optText(2000),
    clientRequestId: uuid,
  })
  .strict()
  .refine((v) => v.paymentDate >= v.declarationDate, {
    path: ['paymentDate'],
    message: 'The payment date cannot be before the declaration date.',
  });
export const settleDividendSchema = z
  .object({
    paidOn: isoDate,
    method: z.enum(['bank_account', 'shareholder_loan']),
    bankAccountId: optUuid,
    reference: optText(100),
  })
  .strict()
  .refine((v) => v.method !== 'bank_account' || !!v.bankAccountId, {
    path: ['bankAccountId'],
    message: 'Choose the bank account.',
  });
export const cancelDividendSchema = z.object({ cancelDate: isoDate, reason }).strict();
export const dividendRecordsSchema = z
  .object({
    t5Status: z.enum(T5_STATUSES).optional(),
    supportingDocumentId: optUuid,
    notes: optText(2000),
    paymentReference: optText(100),
  })
  .strict();

export const generatePeriodsSchema = z.object({ through: isoDate.optional() }).strict();
export const fileGstHstSchema = z
  .object({
    filedOn: isoDate,
    confirmationNumber: optText(60),
    /** The figures the person reviewed. The server refuses if the ledger no longer agrees. */
    reviewed: z.object({ taxCollected: z.string(), itcClaimed: z.string() }).strict(),
    /** Quick Method only: the remittance from the actual return. */
    quickRemittance: z
      .union([moneyAmount, z.literal('')])
      .transform((v) => (v === '' ? null : v))
      .nullable()
      .optional(),
    clientRequestId: uuid,
  })
  .strict();
export const gstHstPaymentSchema = z
  .object({
    periodId: optUuid,
    kind: z.enum(['remittance', 'refund_received', 'instalment', 'prior_balance']),
    paymentDate: isoDate,
    bankAccountId: uuid,
    amount: positiveMoney,
    reference: optText(100),
    clientRequestId: uuid,
  })
  .strict();

export const lockPeriodSchema = z
  .object({ reason: z.string().trim().max(500).optional() })
  .strict();
export const unlockPeriodSchema = z.object({ reason }).strict();
