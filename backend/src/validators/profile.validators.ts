import { classifyLink } from '../utils/links';
import { z } from 'zod';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD');

export const addSkillSchema = z.object({
  skill_name: z.string().trim().min(1).max(100),
  category: z.enum(['technical', 'software', 'specialty', 'general']).optional(),
});

export const addEquipmentSchema = z.object({
  equipment_name: z.string().trim().min(1).max(150),
  brand: z.string().trim().max(100).optional(),
  category: z.enum(['camera', 'lighting', 'grip', 'audio', 'drone', 'lens', 'other']).optional(),
  owns: z.boolean().optional(),
});

export const availableTodaySchema = z.object({ available: z.boolean() });

export const setAvailabilitySchema = z
  .object({
    available_from: isoDate,
    available_to: isoDate,
    status: z.enum(['available', 'busy', 'tentative']).optional(),
    day_rate: z.string().trim().max(50).optional(),
    notes: z.string().max(1000).optional(),
  })
  .refine((d) => d.available_from <= d.available_to, {
    message: 'The end date can\'t be before the start date',
    path: ['available_to'],
  });

export const skillIdParamsSchema = z.object({
  skillId: z.guid('Invalid skill ID'),
});

export const equipmentIdParamsSchema = z.object({
  equipmentId: z.guid('Invalid equipment ID'),
});

export const updateMyProfileSchema = z
  .object({
    primary_craft_id: z.number().int().positive().optional(),
    secondary_craft_id: z.number().int().positive().nullable().optional(),
    bio: z.string().trim().max(2000).nullable().optional(),
    home_city: z.string().trim().min(2).max(100).optional(),
    home_state: z.string().trim().min(2).max(100).optional(),
    portfolio_urls: z.array(z.string().trim().url().max(500)).max(30).optional(),
  })
  .refine((d) => (d.home_city === undefined) === (d.home_state === undefined), {
    message: 'Send home_city and home_state together',
    path: ['home_city'],
  });
export const availabilityIdParamsSchema = z.object({
  availabilityId: z.guid('Invalid availability ID'),
});

export const setProfileLinksSchema = z
  .object({
    links: z
      .array(
        z.object({
          label: z.string().trim().min(1, 'Name each link.').max(60, 'Keep link names under 60 characters.'),
          url: z.string().trim().max(500).refine((v) => classifyLink(v) !== null, 'Use a full https:// link to a public site.'),
        }).strict()
      )
      .max(8, 'You can add up to 8 links.'),
  })
  .strict();