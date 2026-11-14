import { z } from 'zod';

export const contactSchema = z.object({
  name: z.string().trim().min(1, 'Enter your name.').max(120),
  email: z
    .string()
    .trim()
    .min(1, 'Enter your email address.')
    .pipe(z.email('Enter a valid email address.')),
  message: z.string().trim().min(10, 'Tell us a little more (at least 10 characters).').max(4000),
});
export type ContactInput = z.infer<typeof contactSchema>;
