import { z } from 'zod';

/**
 * Response schemas for the operations the mobile app (and any other client) relies on. Keyed by operationId (see
 * docs/api/openapi.json). Each lists the fields a client may depend on; the server may send more (`loose`), never fewer.
 * Money is a decimal string; dates are ISO 8601 strings. The API journey test parses real responses with these.
 */
const id = z.string().uuid();
const iso = z.string();
const page = <T extends z.ZodType>(item: T) =>
  z.object({
    items: z.array(item),
    total: z.number().int().nullable(),
    nextOffset: z.number().int().nullable(),
    syncedAt: iso,
  });
const row = z.looseObject({ id, updatedAt: iso.optional() });

const role = z.enum(['owner', 'admin', 'bookkeeper', 'accountant', 'viewer']);

export const meResponse = z.looseObject({
  user: z.looseObject({ id, email: z.string().nullable(), fullName: z.string() }),
  workspaces: z.array(
    z.looseObject({
      id,
      name: z.string(),
      status: z.string(),
      role,
      corporationScope: z.enum(['all', 'selected']),
    }),
  ),
  corporations: z.array(
    z.looseObject({ id, workspaceId: id, legalName: z.string(), status: z.string(), role }),
  ),
});

const created = z.looseObject({ id });
const deviceRow = z.looseObject({ id, platform: z.string(), createdAt: iso });

export const responseSchemas = {
  getMe: meResponse,
  getExpenses: page(row.extend({ status: z.string() })),
  getInvoices: page(row.extend({ status: z.string() })),
  getClients: page(row),
  getContracts: page(row),
  getTimeEntries: page(row),
  getDocuments: page(row),
  postExpenses: created,
  postTimeEntries: created,
  postInvoices: created,
  postDocuments: z.looseObject({
    id,
    upload: z.looseObject({ path: z.string(), token: z.string() }),
  }),
  postMeDevices: created,
  getMeDevices: z.object({ items: z.array(deviceRow) }),
  getSyncDeletions: z.object({
    items: z.array(
      z.object({
        table: z.enum([
          'invoices',
          'expenses',
          'time_entries',
          'clients',
          'contracts',
          'documents',
          'mileage_logs',
        ]),
        id,
        deletedAt: iso,
      }),
    ),
    horizon: iso,
    syncedAt: iso,
  }),
} as const;

export type ResponseOf<K extends keyof typeof responseSchemas> = z.output<
  (typeof responseSchemas)[K]
>;
