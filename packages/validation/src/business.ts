import { z } from 'zod';
import {
  BILLING_FREQUENCIES,
  BILLING_MODELS,
  CONTRACT_STATUSES,
  CONTRACT_TYPES,
  DOCUMENT_TYPES,
  MAX_TAGS,
  RECURRING_CADENCES,
  normalizeTags,
  quantityProblem,
  validateContractTerms,
} from '@northledger/domain/business';
import { uuid } from './tenancy';

/**
 * Schemas for the Phase 3 business records. Shared by the web forms, the /api/v1 handlers and the mobile app. Every rule
 * that matters is also a database constraint (the Data API bypasses these), pinned by pgTAP 090-business.
 *
 * Conventions: empty optional text arrives as "" from a form and is stored as null; money and quantities are decimal STRINGS
 * (never JS numbers); dates are YYYY-MM-DD.
 */
const text = (what: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `Enter the ${what}.`)
    .max(max, `The ${what} must be at most ${max} characters.`);

/** Optional text: "" and null both mean "none". */
const optText = (what: string, max: number) =>
  z
    .string()
    .trim()
    .max(max, `The ${what} must be at most ${max} characters.`)
    .transform((v) => (v === '' ? null : v))
    .nullable();

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine((v) => {
    const [y, m, d] = v.split('-').map(Number) as [number, number, number];
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }, 'That is not a real date.');

const optDate = z
  .union([isoDate, z.literal('')])
  .transform((v) => (v === '' ? null : v))
  .nullable();

/** Money: a plain decimal string with at most two decimal places and at most 17 digits before the point. */
export const moneyAmount = z
  .string()
  .trim()
  .regex(/^\d{1,17}(\.\d{1,2})?$/, 'Enter an amount such as 1500.00 (at most two decimal places).');
const optMoney = z
  .union([moneyAmount, z.literal('')])
  .transform((v) => (v === '' ? null : v))
  .nullable();

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'That email address is too long.')
  .pipe(z.email('Enter a valid email address.'));
const optEmail = z
  .union([email, z.literal('')])
  .transform((v) => (v === '' ? null : v))
  .nullable();
const optWebsite = z
  .union([
    z
      .string()
      .trim()
      .max(200)
      .regex(/^https?:\/\//i, 'A website starts with http:// or https://.'),
    z.literal(''),
  ])
  .transform((v) => (v === '' ? null : v))
  .nullable();
const currency = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, 'Use a three-letter currency code such as CAD.');
const provinceCode = z.enum([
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
]);

/** Makes every key optional for PATCH while keeping unknown keys an error. */
const patch = <T extends z.ZodRawShape>(shape: T) =>
  z
    .object(shape)
    .partial()
    .strict()
    .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to change.' });

/** Incremental sync: only rows changed at or after this instant (ISO 8601), oldest change first. */
export const updatedSince = z.string().datetime({ offset: true }).optional();

/** Page and search parameters shared by every list. */
export const pageQuery = z.object({
  updatedSince,
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

// ── clients ───────────────────────────────────────────────────────────────────────────────────────────────
const clientShape = {
  name: text('client name', 200),
  companyName: optText('company name', 200),
  email: optEmail,
  phone: optText('phone number', 40),
  website: optWebsite,
  billingAddressLine1: optText('address', 200),
  billingAddressLine2: optText('address', 200),
  billingCity: optText('city', 100),
  billingRegion: optText('province or state', 60),
  billingPostalCode: optText('postal code', 12),
  billingCountry: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, 'Use a two-letter country code such as CA.'),
  taxIdentifier: optText('tax identifier', 40),
  paymentTermsDays: z.number().int().min(0).max(365),
  currency,
  provinceForTax: provinceCode.nullable(),
  isNonResident: z.boolean(),
  notes: optText('notes', 4000),
  status: z.enum(['active', 'archived']),
};
export const createClientSchema = z.strictObject({
  ...clientShape,
  companyName: clientShape.companyName.optional(),
  email: clientShape.email.optional(),
  phone: clientShape.phone.optional(),
  website: clientShape.website.optional(),
  billingAddressLine1: clientShape.billingAddressLine1.optional(),
  billingAddressLine2: clientShape.billingAddressLine2.optional(),
  billingCity: clientShape.billingCity.optional(),
  billingRegion: clientShape.billingRegion.optional(),
  billingPostalCode: clientShape.billingPostalCode.optional(),
  billingCountry: clientShape.billingCountry.default('CA'),
  taxIdentifier: clientShape.taxIdentifier.optional(),
  paymentTermsDays: clientShape.paymentTermsDays.default(30),
  currency: clientShape.currency.default('CAD'),
  provinceForTax: clientShape.provinceForTax.optional(),
  isNonResident: clientShape.isNonResident.default(false),
  notes: clientShape.notes.optional(),
  status: clientShape.status.optional(),
  /** Optional first contact, created together with the client. */
  contact: z
    .strictObject({
      name: text('contact name', 200),
      email: optEmail.optional(),
      phone: optText('phone number', 40).optional(),
      position: optText('position', 100).optional(),
    })
    .optional(),
});
export const updateClientSchema = patch(clientShape);
export const clientListQuery = pageQuery.extend({
  q: z.string().trim().max(100).optional(),
  status: z.enum(['active', 'archived', 'all']).default('active'),
});

export const createContactSchema = z.strictObject({
  name: text('contact name', 200),
  email: optEmail.optional(),
  phone: optText('phone number', 40).optional(),
  position: optText('position', 100).optional(),
  /** Only `true` is accepted: the database keeps exactly one main contact. */
  isPrimary: z.literal(true).optional(),
});
export const updateContactSchema = patch({
  name: text('contact name', 200),
  email: optEmail,
  phone: optText('phone number', 40),
  position: optText('position', 100),
  isPrimary: z.literal(true),
});

// ── suppliers ─────────────────────────────────────────────────────────────────────────────────────────────
const supplierShape = {
  name: text('supplier name', 200),
  email: optEmail,
  phone: optText('phone number', 40),
  website: optWebsite,
  taxNumber: optText('GST/HST number', 40),
  notes: optText('notes', 4000),
  status: z.enum(['active', 'archived']),
};
export const createSupplierSchema = z.strictObject({
  name: supplierShape.name,
  email: supplierShape.email.optional(),
  phone: supplierShape.phone.optional(),
  website: supplierShape.website.optional(),
  taxNumber: supplierShape.taxNumber.optional(),
  notes: supplierShape.notes.optional(),
  status: supplierShape.status.optional(),
});
export const updateSupplierSchema = patch(supplierShape);
export const supplierListQuery = pageQuery.extend({
  q: z.string().trim().max(100).optional(),
  status: z.enum(['active', 'archived', 'all']).default('active'),
});

// ── contracts ─────────────────────────────────────────────────────────────────────────────────────────────
const contractShape = {
  clientId: uuid,
  contractNumber: text('contract number', 40),
  title: text('contract title', 200),
  description: optText('description', 4000),
  contractType: z.enum(CONTRACT_TYPES),
  billingModel: z.enum(BILLING_MODELS),
  hourlyRate: optMoney,
  dailyRate: optMoney,
  fixedAmount: optMoney,
  monthlyRetainer: optMoney,
  expectedHours: z
    .string()
    .trim()
    .regex(/^\d{1,7}(\.\d{1,2})?$/, 'Enter the hours such as 120 or 80.5.')
    .refine((v) => Number(v) > 0, 'Enter more than zero hours.')
    .nullable(),
  startDate: optDate,
  endDate: optDate,
  currency,
  billingFrequency: z.enum(BILLING_FREQUENCIES).nullable(),
  paymentTermsDays: z.number().int().min(0).max(365).nullable(),
  recurringCadence: z.enum(RECURRING_CADENCES).nullable(),
  recurringIntervalDays: z.number().int().min(1).max(366).nullable(),
  recurringNextDate: optDate,
  renewalReminderDays: z.number().int().min(0).max(365).nullable(),
  status: z.enum(CONTRACT_STATUSES),
};

export const createContractSchema = z
  .strictObject({
    ...contractShape,
    description: contractShape.description.optional(),
    hourlyRate: contractShape.hourlyRate.optional(),
    dailyRate: contractShape.dailyRate.optional(),
    fixedAmount: contractShape.fixedAmount.optional(),
    monthlyRetainer: contractShape.monthlyRetainer.optional(),
    expectedHours: contractShape.expectedHours.optional(),
    startDate: contractShape.startDate.optional(),
    endDate: contractShape.endDate.optional(),
    currency: contractShape.currency.default('CAD'),
    billingFrequency: contractShape.billingFrequency.optional(),
    paymentTermsDays: contractShape.paymentTermsDays.optional(),
    recurringCadence: contractShape.recurringCadence.optional(),
    recurringIntervalDays: contractShape.recurringIntervalDays.optional(),
    recurringNextDate: contractShape.recurringNextDate.optional(),
    renewalReminderDays: contractShape.renewalReminderDays.optional(),
    status: contractShape.status.default('draft'),
  })
  .superRefine((v, ctx) => {
    for (const issue of validateContractTerms(v)) {
      ctx.addIssue({ code: 'custom', path: [issue.field], message: issue.message });
    }
  });
export const updateContractSchema = patch(contractShape);
export const contractListQuery = pageQuery.extend({
  q: z.string().trim().max(100).optional(),
  clientId: uuid.optional(),
  status: z.enum([...CONTRACT_STATUSES, 'open', 'all']).default('open'),
});

// ── time entries ──────────────────────────────────────────────────────────────────────────────────────────
const timeShape = {
  contractId: uuid,
  date: isoDate,
  quantity: z.string().trim(),
  unit: z.enum(['hours', 'days']),
  description: optText('description', 1000),
  billable: z.boolean(),
};
export const createTimeEntrySchema = z
  .strictObject({
    ...timeShape,
    description: timeShape.description.optional(),
    billable: timeShape.billable.default(true),
    clientRequestId: uuid.optional(),
  })
  .superRefine((v, ctx) => {
    const problem = quantityProblem(v.quantity, v.unit);
    if (problem) ctx.addIssue({ code: 'custom', path: ['quantity'], message: problem });
  });
export const updateTimeEntrySchema = patch(timeShape).superRefine((v, ctx) => {
  if (v.quantity !== undefined) {
    const problem = quantityProblem(v.quantity, v.unit ?? 'hours');
    if (problem) ctx.addIssue({ code: 'custom', path: ['quantity'], message: problem });
  }
});
export const timeListQuery = pageQuery.extend({
  from: isoDate.optional(),
  to: isoDate.optional(),
  contractId: uuid.optional(),
  clientId: uuid.optional(),
  billable: z.enum(['true', 'false']).optional(),
  status: z.enum(['unbilled', 'invoiced', 'non_billable']).optional(),
});

// ── corporation settings, GST/HST and payroll history ─────────────────────────────────────────────────────
export const gstHstNumber = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    /^[0-9]{9}RT[0-9]{4}$/,
    'A GST/HST number is 9 digits, then RT, then 4 digits (for example 123456789RT0001).',
  );

export const setGstRegistrationSchema = z
  .strictObject({
    registered: z.boolean(),
    gstHstNumber: gstHstNumber.nullable().optional(),
    filingFrequency: z.enum(['monthly', 'quarterly', 'annual']).nullable().optional(),
    effectiveFrom: isoDate,
  })
  .superRefine((v, ctx) => {
    if (v.registered && !v.gstHstNumber)
      ctx.addIssue({
        code: 'custom',
        path: ['gstHstNumber'],
        message: 'Enter the GST/HST number.',
      });
    if (v.registered && !v.filingFrequency)
      ctx.addIssue({
        code: 'custom',
        path: ['filingFrequency'],
        message: 'Choose how often you file.',
      });
  });
export const setGstMethodSchema = z.strictObject({
  method: z.enum(['regular', 'quick']),
  effectiveFrom: isoDate,
});
export const setPayrollSettingsSchema = z
  .strictObject({
    payrollAccountStatus: z.enum(['not_registered', 'registered', 'not_applicable']),
    remitterType: z
      .enum(['regular', 'quarterly', 'accelerated_1', 'accelerated_2'])
      .nullable()
      .optional(),
    effectiveFrom: isoDate,
  })
  .superRefine((v, ctx) => {
    if (v.remitterType && v.payrollAccountStatus !== 'registered')
      ctx.addIssue({
        code: 'custom',
        path: ['remitterType'],
        message: 'A remitter type applies only to a registered payroll account.',
      });
  });

export const corporationProfileSchema = patch({
  addressLine1: optText('address', 200),
  addressLine2: optText('address', 200),
  city: optText('city', 100),
  postalCode: optText('postal code', 12),
  industry: optText('industry', 120),
  website: optWebsite,
  reportingPreference: z.enum(['accrual', 'cash']),
  invoicesOtherCurrencies: z.boolean(),
});

export const ONBOARDING_STEP_KEYS = [
  'profile',
  'shareholders',
  'tax',
  'banks',
  'first_client',
  'first_contract',
  'opening_balances',
] as const;
export const setOnboardingStepSchema = z.strictObject({
  step: z.enum(ONBOARDING_STEP_KEYS),
  state: z.enum(['done', 'skipped', 'open']),
});

export const updateProfileSchema = patch({
  fullName: text('name', 120),
  timezone: z.string().trim().min(1).max(64),
});

// ── bank accounts and shareholders ────────────────────────────────────────────────────────────────────────
const bankShape = {
  name: text('account name', 100),
  accountType: z.enum(['chequing', 'savings', 'credit_card', 'line_of_credit', 'other']),
  institution: optText('institution', 100),
  lastFour: z
    .union([
      z
        .string()
        .trim()
        .regex(/^[0-9]{4}$/, 'Enter exactly the last four digits. Never the full number.'),
      z.literal(''),
    ])
    .transform((v) => (v === '' ? null : v))
    .nullable(),
  currency,
  status: z.enum(['active', 'archived']),
};
export const createBankAccountSchema = z.strictObject({
  name: bankShape.name,
  accountType: bankShape.accountType,
  institution: bankShape.institution.optional(),
  lastFour: bankShape.lastFour.optional(),
  currency: bankShape.currency.default('CAD'),
});
export const updateBankAccountSchema = patch(bankShape);

export const createShareholderSchema = z.strictObject({
  name: text('shareholder name', 200),
  /** Optional first holding, recorded together with the shareholder. */
  holding: z
    .strictObject({
      shareClass: text('share class', 60),
      isVoting: z.boolean().default(true),
      ownershipPercentage: z.string().trim(),
      effectiveFrom: isoDate,
    })
    .optional(),
});
export const updateShareholderSchema = patch({
  name: text('shareholder name', 200),
  status: z.enum(['active', 'archived']),
});
const percentage = z
  .string()
  .trim()
  .regex(/^\d{1,3}(\.\d{1,4})?$/, 'Enter a percentage such as 40 or 33.3333.')
  .refine(
    (v) => Number(v) > 0 && Number(v) <= 100,
    'A percentage must be more than 0 and at most 100.',
  );
export const setShareholdingSchema = z.strictObject({
  shareClass: text('share class', 60),
  isVoting: z.boolean().default(true),
  ownershipPercentage: percentage,
  effectiveFrom: isoDate,
});
// the optional first holding of a new shareholder uses the same percentage rule
export const createShareholderWithHoldingSchema = createShareholderSchema.superRefine((v, ctx) => {
  if (v.holding) {
    const r = percentage.safeParse(v.holding.ownershipPercentage);
    if (!r.success)
      ctx.addIssue({
        code: 'custom',
        path: ['holding', 'ownershipPercentage'],
        message: r.error.issues[0]!.message,
      });
  }
});

// ── opening balances ──────────────────────────────────────────────────────────────────────────────────────
export const OPENING_LINE_TYPES = [
  'bank_balance',
  'card_balance_owing',
  'receivables',
  'gst_hst_payable',
  'gst_hst_receivable',
  'shareholder_loan_owed_to_shareholder',
  'shareholder_loan_owed_by_shareholder',
  'other_asset',
  'other_liability',
] as const;
export const saveOpeningBalancesSchema = z
  .strictObject({
    asOfDate: isoDate,
    deferredToAccountant: z.boolean().default(false),
    lines: z
      .array(
        z.strictObject({
          lineType: z.enum(OPENING_LINE_TYPES),
          amount: moneyAmount,
          bankAccountId: uuid.nullable().optional(),
          shareholderId: uuid.nullable().optional(),
          memo: optText('note', 200).optional(),
        }),
      )
      .max(100),
  })
  .superRefine((v, ctx) => {
    v.lines.forEach((l, i) => {
      const needsBank = l.lineType === 'bank_balance' || l.lineType === 'card_balance_owing';
      const needsHolder = l.lineType.startsWith('shareholder_loan');
      if (needsBank && !l.bankAccountId)
        ctx.addIssue({
          code: 'custom',
          path: ['lines', i, 'bankAccountId'],
          message: 'Choose the account.',
        });
      if (!needsBank && l.bankAccountId)
        ctx.addIssue({
          code: 'custom',
          path: ['lines', i, 'bankAccountId'],
          message: 'This line has no account.',
        });
      if (needsHolder && !l.shareholderId)
        ctx.addIssue({
          code: 'custom',
          path: ['lines', i, 'shareholderId'],
          message: 'Choose the shareholder.',
        });
      if (!needsHolder && l.shareholderId)
        ctx.addIssue({
          code: 'custom',
          path: ['lines', i, 'shareholderId'],
          message: 'This line has no shareholder.',
        });
    });
  });

// ── documents ─────────────────────────────────────────────────────────────────────────────────────────────
export const documentTypeEnum = z.enum(DOCUMENT_TYPES);
const tagsField = z
  .array(z.string().trim().max(60))
  .max(MAX_TAGS + 5)
  .transform((v, ctx) => {
    const { tags, rejected } = normalizeTags(v);
    if (rejected.length > 0) {
      ctx.addIssue({
        code: 'custom',
        message: `These tags are not allowed: ${rejected.slice(0, 3).join(', ')}. Use letters, digits, spaces, - or _ (up to 40 characters, at most ${MAX_TAGS} tags).`,
      });
      return z.NEVER;
    }
    return tags;
  });
export const updateDocumentSchema = patch({
  fileName: z
    .string()
    .trim()
    .min(1, 'Enter a file name.')
    .max(200, 'That file name is too long.')
    .refine(
      (v) => !/[\\/\x00-\x1f]/.test(v),
      'A file name cannot contain slashes or control characters.',
    ),
  documentType: documentTypeEnum,
  tags: tagsField,
  description: optText('description', 1000),
  isSensitive: z.boolean(),
  archived: z.boolean(),
});
export const documentListQuery = pageQuery.extend({
  q: z.string().trim().max(100).optional(),
  type: documentTypeEnum.optional(),
  tag: z.string().trim().toLowerCase().max(40).optional(),
  clientId: uuid.optional(),
  contractId: uuid.optional(),
  status: z.enum(['available', 'archived']).default('available'),
});
export const linkDocumentSchema = z.strictObject({ documentId: uuid });

/** GET /corporations/{id}/sync/deletions: deletions since a time (omit `since` for everything still kept). */
export const syncDeletionsQuery = z.object({
  since: updatedSince,
  limit: z.coerce.number().int().min(1).max(1000).default(500),
});
