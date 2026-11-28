import { z } from 'zod';

/** One accepted row of a client CSV import. Strict: a field the database does not know is refused, never ignored. */
const importRow = z
  .object({
    name: z.string().trim().min(1).max(200),
    company_name: z.string().max(200).optional(),
    email: z.string().max(254).optional(),
    phone: z.string().max(40).optional(),
    website: z.string().max(200).optional(),
    billing_address_line1: z.string().max(200).optional(),
    billing_address_line2: z.string().max(200).optional(),
    billing_city: z.string().max(100).optional(),
    billing_region: z.string().max(60).optional(),
    billing_postal_code: z.string().max(12).optional(),
    billing_country: z.string().length(2).optional(),
    tax_identifier: z.string().max(40).optional(),
    payment_terms_days: z.number().int().min(0).max(365).optional(),
    province_for_tax: z.string().max(2).optional(),
    notes: z.string().max(4000).optional(),
  })
  .strict();

export const importClientsSchema = z
  .object({
    fileName: z.string().trim().min(1).max(200),
    rows: z.array(importRow).min(1).max(500),
  })
  .strict();
export type ImportClientsInput = z.infer<typeof importClientsSchema>;
