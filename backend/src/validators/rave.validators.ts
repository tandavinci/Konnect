import { z } from 'zod';

export const giveRaveSchema = z.object({
  context: z.string().max(100).optional().default('Portfolio Appreciation'),
});

export const raveParamsSchema = z.object({
  receiverId: z.string().uuid('Invalid user ID'),
});

export const userIdParamsSchema = z.object({
  userId: z.string().uuid('Invalid user ID'),
});

export const raveFeedQuerySchema = z.object({
  page: z.string().optional().default('1'),
  limit: z.string().optional().default('20'),
  craft_id: z.string().optional(),
});
