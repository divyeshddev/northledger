import { z } from 'zod';
import { MEMBER_ROLES } from '@northledger/domain/permissions';
import { DOCUMENT_TYPES } from '@northledger/domain/business';

/** Shared by the web forms, the /api/v1 handlers and the mobile app (ARCHITECTURE §A.2). */

export const uuid = z.uuid('That is not a valid id.');

const name = (what: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `Enter the ${what}.`)
    .max(max, `The ${what} must be at most ${max} characters.`);

const email = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Enter a valid email address.')
  .max(254, 'That email address is too long.')
  .pipe(z.email('Enter a valid email address.'));

export const memberRole = z.enum(MEMBER_ROLES);
export const invitableRole = z.enum(['admin', 'bookkeeper', 'accountant', 'viewer']);

export const createWorkspaceSchema = z.object({ name: name('workspace name', 100) });

export const updateWorkspaceSchema = z
  .object({
    name: name('workspace name', 100).optional(),
    settings: z.record(z.string(), z.unknown()).optional(),
  })
  .refine((v) => v.name !== undefined || v.settings !== undefined, {
    message: 'Nothing to change.',
  });

const provinces = [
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
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.');
const businessNumber = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    /^[0-9]{9}([A-Z]{2}[0-9]{4})?$/,
    'A business number is 9 digits, optionally followed by a program account such as RT0001.',
  );

export const createCorporationSchema = z.object({
  legalName: name('legal name', 200),
  operatingName: name('operating name', 200).optional(),
  businessNumber: businessNumber.optional(),
  province: z.enum(provinces).default('ON'),
  incorporationDate: isoDate.optional(),
  fiscalYearEndMonth: z.number().int().min(1).max(12).default(12),
  fiscalYearEndDay: z.number().int().min(1).max(31).default(31),
  timezone: z.string().trim().min(1).max(64).default('America/Toronto'),
});

/** Keys mirror public.update_corporation_settings; the database re-checks capability per key. */
export const updateCorporationSettingsSchema = z
  .object({
    legalName: name('legal name', 200),
    businessNumber: businessNumber.nullable(),
    province: z.enum(provinces),
    incorporationDate: isoDate.nullable(),
    fiscalYearEndMonth: z.number().int().min(1).max(12),
    fiscalYearEndDay: z.number().int().min(1).max(31),
    timezone: z.string().trim().min(1).max(64),
    functionalCurrency: z.string().regex(/^[A-Za-z]{3}$/),
    operatingName: z.string().trim().max(200).nullable(),
    settings: z.record(z.string(), z.unknown()),
    addressLine1: z.string().trim().max(200).nullable(),
    addressLine2: z.string().trim().max(200).nullable(),
    city: z.string().trim().max(100).nullable(),
    postalCode: z.string().trim().max(12).nullable(),
    industry: z.string().trim().max(120).nullable(),
    website: z
      .string()
      .trim()
      .max(200)
      .regex(/^https?:\/\//i, 'A website starts with http:// or https://.')
      .nullable(),
    reportingPreference: z.enum(['accrual', 'cash']),
    invoicesOtherCurrencies: z.boolean(),
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to change.' });

export const inviteMemberSchema = z
  .object({
    email,
    role: invitableRole,
    corporationScope: z.enum(['all', 'selected']).default('all'),
    corporationIds: z.array(uuid).max(50).optional(),
  })
  .refine(
    (v) =>
      (v.corporationScope === 'selected') ===
      (v.corporationIds !== undefined && v.corporationIds.length > 0),
    {
      message: 'Choose corporations for a selected scope, and none for all corporations.',
      path: ['corporationIds'],
    },
  );

export const acceptInvitationSchema = z.object({
  token: z.string().regex(/^[0-9a-f]{64}$/, 'This invitation link is not valid.'),
});

export const changeMemberSchema = z
  .object({
    role: invitableRole.optional(),
    corporationScope: z.enum(['all', 'selected']).optional(),
    corporationIds: z.array(uuid).max(50).optional(),
  })
  .refine((v) => v.role !== undefined || v.corporationScope !== undefined, {
    message: 'Nothing to change.',
  })
  .refine(
    (v) =>
      v.corporationScope === undefined ||
      (v.corporationScope === 'selected') ===
        (v.corporationIds !== undefined && v.corporationIds.length > 0),
    {
      message: 'Choose corporations for a selected scope, and none for all corporations.',
      path: ['corporationIds'],
    },
  );

export const transferOwnershipSchema = z.object({ toUserId: uuid });

export const DOCUMENT_CONTENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png'] as const;
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export const createDocumentSchema = z.object({
  fileName: z
    .string()
    .trim()
    .min(1, 'Enter a file name.')
    .max(200, 'That file name is too long.')
    .refine(
      (v) => !/[\\/\x00-\x1f]/.test(v),
      'A file name cannot contain slashes or control characters.',
    ),
  contentType: z.enum(DOCUMENT_CONTENT_TYPES, {
    error: 'Only PDF, JPEG and PNG files are accepted.',
  }),
  fileSize: z
    .number()
    .int()
    .min(1, 'The file is empty.')
    .max(MAX_DOCUMENT_BYTES, 'Files can be at most 10 MB.'),
  documentType: z.enum(DOCUMENT_TYPES).default('other'),
  isSensitive: z.boolean().default(true),
  clientRequestId: uuid.optional(),
});

export const auditQuerySchema = z.object({
  before: z.string().datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const authEventSchema = z.object({ event: z.enum(['sign_in', 'sign_out']) });

/** Push-notification device registration (Phase 8: storage and API only; nothing sends a push yet). */
export const registerDeviceSchema = z
  .object({
    platform: z.enum(['ios', 'android', 'web']),
    token: z
      .string()
      .min(16, 'The device token is too short.')
      .max(4096, 'The device token is too long.'),
    deviceName: z.string().trim().min(1).max(120).optional(),
    appVersion: z.string().trim().min(1).max(40).optional(),
  })
  .strict();
