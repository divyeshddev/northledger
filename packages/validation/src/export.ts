import { z } from 'zod';

/** Data export: no `table` returns the manifest; with `table` returns one page of it. The table is checked again in SQL. */
export const exportQuery = z.strictObject({
  table: z
    .string()
    .regex(/^[a-z_]{1,40}\.[a-z_]{1,60}$/, 'That is not a table name.')
    .optional(),
  offset: z.coerce.number().int().min(0).max(10_000_000).default(0),
  limit: z.coerce.number().int().min(1).max(1000).default(500),
});
