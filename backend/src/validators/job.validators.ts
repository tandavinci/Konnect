import { z } from 'zod';

export const createJobSchema = z.object({
  title: z.string().min(5).max(255),
  description: z.string().min(20).max(5000),
  target_craft_id: z.number().int().positive(),
  location: z.string().max(255).optional(),
  budget_range: z.string().max(100).optional(),
});

export const updateJobSchema = z.object({
  title: z.string().min(5).max(255).optional(),
  description: z.string().min(20).max(5000).optional(),
  status: z.enum(['OPEN', 'CLOSED', 'FILLED']).optional(),
});

export const addCommentSchema = z.object({
  comment_text: z.string().min(10).max(2000),
});

export const jobIdParamsSchema = z.object({
  jobId: z.string().uuid('Invalid job ID'),
});

export const commentIdParamsSchema = z.object({
  commentId: z.string().uuid('Invalid comment ID'),
});

export const jobListQuerySchema = z.object({
  page: z.string().optional().default('1'),
  limit: z.string().optional().default('20'),
  craft_id: z.string().optional(),
  status: z.string().optional(),
  poster_id: z.string().optional(),
});
