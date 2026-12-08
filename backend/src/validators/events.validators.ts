import { z } from 'zod';

/** Actions the member took on purpose. Accepted with or without tracking consent. */
export const FUNCTIONAL_EVENTS = ['react', 'comment', 'apply', 'hide', 'report', 'message_start', 'ad_click'] as const;
/** Passive signals. Dropped unless the member has turned tracking on. */
export const TRACKING_EVENTS = ['impression', 'dwell', 'skip'] as const;

export const TARGET_TYPES = ['post', 'profile', 'crew_call', 'ad', 'job'] as const;

export const eventSchema = z
  .object({
    id: z.string().uuid(),
    type: z.enum([...FUNCTIONAL_EVENTS, ...TRACKING_EVENTS]),
    target_type: z.enum(TARGET_TYPES),
    target_id: z.string().uuid(),
    /** Milliseconds, for dwell only. */
    value: z.number().int().min(0).max(600_000).optional(),
  })
  .strict();

export const eventsBodySchema = z.object({ events: z.array(eventSchema).min(1).max(50) }).strict();

export type ActivityEvent = z.infer<typeof eventSchema>;
