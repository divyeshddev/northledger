import { z } from 'zod';
import { uuid } from './tenancy';

/** Query parameters of GET /api/v1/corporations/{id}/reports/{report}. Dates are YYYY-MM-DD; the period is at most five years. */
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine((v) => {
    const [y, m, d] = v.split('-').map(Number) as [number, number, number];
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }, 'That is not a real date.');

export const REPORT_NAMES = [
  'dashboard',
  'trial-balance',
  'profit-and-loss',
  'balance-sheet',
  'general-ledger',
  'ar-aging',
  'gifi-summary',
  'monthly-pl',
] as const;
export const reportNameSchema = z.enum(REPORT_NAMES);
export type ReportName = z.infer<typeof reportNameSchema>;

export const reportQuerySchema = z
  .object({
    from: isoDate,
    to: isoDate,
    accountId: uuid.optional(),
    format: z.enum(['json', 'csv']).default('json'),
  })
  .strict()
  .refine((q) => q.to >= q.from, {
    message: 'The period must end on or after its start.',
    path: ['to'],
  })
  .refine((q) => (Date.parse(q.to) - Date.parse(q.from)) / 86_400_000 <= 1830, {
    message: 'Choose a period of up to five years.',
    path: ['to'],
  });
export type ReportQuery = z.infer<typeof reportQuerySchema>;
