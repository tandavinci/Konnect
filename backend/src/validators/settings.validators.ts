import { z } from 'zod';

// Every field is optional so a client can send only what changed.
export const updateSettingsSchema = z
  .object({
    intent: z.enum(['crew', 'recruiter', 'both']),
    theme: z.enum(['system', 'light', 'dark']),
    tracking_consent: z.boolean(),
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Send at least one setting to change');
