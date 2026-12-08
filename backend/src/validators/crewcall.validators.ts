import { z } from 'zod';

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD')
  .refine((s) => !Number.isNaN(Date.parse(s)), 'Not a real date');

const tagList = z.array(z.string().trim().min(1).max(100)).max(30);

export const createCrewCallSchema = z
  .object({
    title: z.string().trim().min(3).max(255),
    description: z.string().max(5000).optional(),
    target_craft_id: z.number().int().positive(),
    required_skills: tagList.optional(),
    required_equipment: tagList.optional(),
    start_date: isoDate,
    end_date: isoDate,
    location_city: z.string().trim().max(100).optional(),
    location_state: z.string().trim().max(100).optional(),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    radius_km: z.number().int().min(1).max(500).optional(),
    day_rate: z.string().trim().max(100).optional(),
    budget_notes: z.string().max(2000).optional(),
    urgency: z.enum(['urgent', 'normal', 'planned']).optional(),
  })
  .refine((d) => d.start_date <= d.end_date, {
    message: 'The end date can\'t be before the start date',
    path: ['end_date'],
  })
  .refine((d) => (d.latitude === undefined) === (d.longitude === undefined), {
    message: 'Send both latitude and longitude, or neither',
    path: ['latitude'],
  });

export const crewCallListQuerySchema = z.object({
  page: z.string().regex(/^\d+$/).optional(),
  limit: z.string().regex(/^\d+$/).optional(),
  craft_id: z.string().regex(/^\d+$/).optional(),
  city: z.string().max(100).optional(),
  urgency: z.enum(['urgent', 'normal', 'planned']).optional(),
});

export const uuidIdParamsSchema = z.object({
  id: z.string().uuid('Invalid ID'),
});

export const applicationIdParamsSchema = z.object({
  appId: z.string().uuid('Invalid application ID'),
});

export const applyToCrewCallSchema = z.object({
  day_rate: z.string().trim().max(50).optional(),
  note: z.string().max(1000).optional(),
});

export const respondToApplicationSchema = z.object({
  accept: z.boolean({ required_error: 'Say whether to accept or decline', invalid_type_error: 'accept must be true or false' }),
});

export const updateCrewCallSchema = z
  .object({
    title: z.string().trim().min(3).max(255).optional(),
    description: z.string().max(5000).optional(),
    target_craft_id: z.number().int().positive().optional(),
    required_skills: tagList.optional(),
    required_equipment: tagList.optional(),
    start_date: isoDate.optional(),
    end_date: isoDate.optional(),
    location_city: z.string().trim().max(100).optional(),
    location_state: z.string().trim().max(100).optional(),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    radius_km: z.number().int().min(1).max(500).optional(),
    day_rate: z.string().trim().max(100).optional(),
    budget_notes: z.string().max(2000).optional(),
    urgency: z.enum(['urgent', 'normal', 'planned']).optional(),
  })
  .refine((d) => !d.start_date || !d.end_date || d.start_date <= d.end_date, {
    message: 'The end date can\'t be before the start date',
    path: ['end_date'],
  })
  .refine((d) => (d.latitude === undefined) === (d.longitude === undefined), {
    message: 'Send both latitude and longitude, or neither',
    path: ['latitude'],
  });