import { z } from 'zod';

export const requestSupportAccessSchema = z
  .object({
    workspaceId: z.string().uuid(),
    reason: z.string().trim().min(5).max(500),
  })
  .strict();

export const approveSupportAccessSchema = z
  .object({ minutes: z.number().int().min(5).max(480) })
  .strict();
