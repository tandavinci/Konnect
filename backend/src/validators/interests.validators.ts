import { z } from 'zod';

// Replace semantics: the list sent is the full set of picks.
export const setInterestsSchema = z
  .object({
    interest_ids: z
      .array(z.number().int().positive())
      .min(3, 'Pick at least 3 interests.')
      .max(10, 'Pick up to 10 interests.'),
  })
  .strict();
