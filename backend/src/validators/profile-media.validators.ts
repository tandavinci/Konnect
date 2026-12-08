import { z } from 'zod';

export const MAX_VIDEO_BYTES = 40 * 1024 * 1024;

export const slotParam = z.object({ slot: z.coerce.number().int().min(1).max(4) });

export const videoInitSchema = z.object({
  mime: z.enum(['video/mp4', 'video/quicktime'], { message: 'Pick an MP4 or MOV video.' }),
  bytes: z.coerce.number().int().min(1),
});

export const videoCompleteSchema = z.object({
  key: z.string().min(10).max(300),
});
