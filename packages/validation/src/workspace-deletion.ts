import { z } from 'zod';

/** Asking to delete a workspace: the typed name and the export acknowledgement are re-checked by the database. */
export const requestDeletionSchema = z.strictObject({
  confirmName: z.string().trim().min(1).max(100),
  exportAcknowledged: z.literal(true, {
    error: 'Confirm that you have exported your records, or accept deleting without an export.',
  }),
});
export type RequestDeletionInput = z.infer<typeof requestDeletionSchema>;
