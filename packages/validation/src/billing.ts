import { z } from 'zod';

/** Plans an owner can buy on the web (the free and accountant plans are not sold through Checkout). */
export const checkoutSchema = z.strictObject({
  plan: z.enum(['starter', 'professional', 'business']),
  interval: z.enum(['month', 'year']),
});
export type CheckoutInput = z.infer<typeof checkoutSchema>;
