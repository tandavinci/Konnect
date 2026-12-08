import { z } from 'zod';
import { parseSafeHttpsUrl } from '../utils/url';

// multipart sends strings; JSON sends numbers. Accept "1,2,3", ["1","2"] or [1,2].
const idList = z.preprocess((v) => {
  if (typeof v === 'string') return v.split(',').map((s) => s.trim()).filter(Boolean).map(Number);
  if (Array.isArray(v)) return v.map((x) => (typeof x === 'string' ? Number(x) : x));
  return v;
}, z.array(z.number().int().positive()).min(1, 'Add at least 1 interest tag.').max(5, 'Add up to 5 interest tags.'));

export const createPostSchema = z
  .object({
    body: z.string().trim().min(1, 'Write something to post.').max(2000, 'Keep it under 2000 characters.'),
    link_url: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ? v : undefined))
      .refine((v) => v === undefined || parseSafeHttpsUrl(v) !== null, 'Use a full https:// link to a public site.'),
    interest_ids: idList,
  })
  .strict();

export const reportSchema = z.object({ reason: z.string().trim().min(3, 'Say what is wrong.').max(500) }).strict();

export const createPostCommentSchema = z.object({ body: z.string().trim().min(1, 'Write a comment.').max(1000, 'Keep it under 1000 characters.') }).strict();

export const idParam = z.object({ id: z.string().uuid() });
export const commentParams = z.object({ id: z.string().uuid(), commentId: z.string().uuid() });
