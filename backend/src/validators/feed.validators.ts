import { z } from 'zod';

export const feedQuerySchema = z.object({
  cursor: z.string().max(400).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  filter: z.enum(['for_you', 'following', 'rising', 'nearby']).default('for_you'),
});

export const hideSchema = z
  .object({ type: z.enum(['post', 'person', 'call']), id: z.string().uuid() })
  .strict();

