import { z } from 'zod';

export const TIER_TYPES = ['crew_only', 'crew_core_kit', 'full_turnkey'] as const;

const gearList = z.array(z.string().trim().min(1).max(100)).max(30);

export const createPackageSchema = z.object({
  title: z.string().trim().min(2).max(120),
  tier_type: z.enum(TIER_TYPES),
  day_rate: z.number().int().min(1).max(10_000_000),
  shift_hours: z.union([z.literal(8), z.literal(12)], { error: 'Shift length is 8 or 12 hours' }).optional(),
  gear_included: gearList.optional(),
  deliverables: z.string().trim().max(1000).optional(),
});

export const updatePackageSchema = z
  .object({
    title: z.string().trim().min(2).max(120),
    day_rate: z.number().int().min(1).max(10_000_000),
    shift_hours: z.union([z.literal(8), z.literal(12)], { error: 'Shift length is 8 or 12 hours' }),
    gear_included: gearList,
    deliverables: z.string().trim().max(1000),
  })
  .partial()
  .refine((o) => Object.keys(o).length > 0, 'Nothing to update');

export const packageIdParam = z.object({ id: z.guid() });
export const userIdParam = z.object({ userId: z.guid() });

export const inviteSchema = z.object({
  crew_call_id: z.guid().optional(),
  message: z.string().trim().max(500).optional(),
});
