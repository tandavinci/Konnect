import { z } from 'zod';

export const setHomeLocationSchema = z.object({
  home_city: z.string().min(2).max(100),
  home_state: z.string().min(2).max(100),
  home_country: z.string().min(2).max(100).optional().default('India'),
});

export const updateLiveLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export const nearbyQuerySchema = z.object({
  latitude: z.string().refine((v) => {
    const n = parseFloat(v);
    return !isNaN(n) && n >= -90 && n <= 90;
  }, 'Invalid latitude'),
  longitude: z.string().refine((v) => {
    const n = parseFloat(v);
    return !isNaN(n) && n >= -180 && n <= 180;
  }, 'Invalid longitude'),
  radius_km: z.string().optional().default('25'),
  craft_id: z.string().optional(),
  package_tier: z.enum(['crew_only', 'crew_core_kit', 'full_turnkey']).optional(),
  max_day_rate: z.string().regex(/^\d{1,8}$/, 'Day rate must be a whole number').optional(),
  page: z.string().optional().default('1'),
  limit: z.string().optional().default('20'),
});

export const citySearchQuerySchema = z.object({
  city: z.string().min(2).max(100).optional(),
  state: z.string().min(2).max(100).optional(),
  craft_id: z.string().optional(),
  page: z.string().optional().default('1'),
  limit: z.string().optional().default('20'),
});
