import { z } from 'zod';

const uuid = z.string().uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD');
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'Use the format HH:MM (24 hour)');

export const teamParams = z.object({ teamId: uuid });
export const teamItemParams = z.object({ teamId: uuid, id: uuid });
export const teamDayParams = z.object({ teamId: uuid, dayId: uuid });

export const createChannelSchema = z.object({
  name: z.string().trim().min(2, 'Give the channel a name.').max(40).regex(/^[A-Za-z0-9][A-Za-z0-9 _-]*$/, 'Use letters, numbers, spaces, dashes or underscores.'),
});

export const messagesQuery = z.object({
  limit: z.string().regex(/^\d+$/).optional(),
  before: z.string().datetime({ offset: true }).optional(),
  channel_id: uuid.optional(),
});

export const taskStatus = z.enum(['todo', 'doing', 'blocked', 'done']);

export const createTaskSchema = z.object({
  title: z.string().trim().min(1, 'Give the task a title.').max(200),
  description: z.string().max(5000).optional(),
  status: taskStatus.optional(),
  priority: z.enum(['low', 'normal', 'high']).optional(),
  assignee_id: uuid.nullable().optional(),
  due_date: isoDate.nullable().optional(),
  shoot_day_id: uuid.nullable().optional(),
  channel_id: uuid.nullable().optional(),
});

export const updateTaskSchema = createTaskSchema
  .partial()
  .extend({ position: z.number().int().min(0).max(100000).optional() })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to change.' });

export const tasksQuery = z.object({
  status: taskStatus.optional(),
  assignee_id: uuid.optional(),
  mine: z.enum(['true', 'false']).optional(),
});

export const createShootDaySchema = z.object({
  shoot_date: isoDate,
  title: z.string().trim().min(1, 'Give the shoot day a title.').max(200),
  call_time: time.nullable().optional(),
  wrap_time: time.nullable().optional(),
  location_name: z.string().trim().max(200).nullable().optional(),
  address: z.string().trim().max(500).nullable().optional(),
  notes: z.string().max(5000).nullable().optional(),
  status: z.enum(['planned', 'shot', 'cancelled']).optional(),
});

export const updateShootDaySchema = createShootDaySchema
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to change.' });

export const callSheetSchema = z.object({
  general_call_time: time.nullable().optional(),
  hospital_name: z.string().trim().max(200).nullable().optional(),
  hospital_address: z.string().trim().max(500).nullable().optional(),
  emergency_contact: z.string().trim().max(200).nullable().optional(),
  weather_note: z.string().trim().max(500).nullable().optional(),
  notes: z.string().max(5000).nullable().optional(),
  scenes: z
    .array(
      z.object({
        scene_no: z.string().trim().max(20),
        set: z.string().trim().max(200).optional(),
        pages: z.string().trim().max(20).optional(),
        notes: z.string().trim().max(500).optional(),
      })
    )
    .max(60)
    .optional(),
  entries: z
    .array(
      z.object({
        user_id: uuid.nullable().optional(),
        display_name: z.string().trim().min(1).max(200),
        role: z.string().trim().max(100).nullable().optional(),
        call_time: time.nullable().optional(),
        notes: z.string().trim().max(500).nullable().optional(),
      })
    )
    .max(200)
    .optional(),
});

// ---- Release 2 ----
export const FILE_TYPES: Record<string, 'doc' | 'media'> = {
  'image/jpeg': 'doc',
  'image/png': 'doc',
  'image/webp': 'doc',
  'application/pdf': 'doc',
  'video/mp4': 'media',
  'video/quicktime': 'media',
  'audio/mpeg': 'media',
  'audio/mp4': 'media',
  'audio/wav': 'media',
  'audio/x-wav': 'media',
};
export const MAX_DOC_BYTES = 25 * 1024 * 1024;
export const MAX_MEDIA_BYTES = 100 * 1024 * 1024;
export const MAX_TEAM_BYTES = 2 * 1024 * 1024 * 1024;

export const fileInitSchema = z.object({
  name: z.string().trim().min(1).max(200).regex(/^[^\\/\0]+$/, 'That file name has characters we can\'t use.'),
  mime: z.string().refine((m) => m in FILE_TYPES, { message: 'Use an image, PDF, MP4/MOV video or MP3/M4A/WAV audio.' }),
  bytes: z.coerce.number().int().min(1),
  channel_id: uuid.optional(),
});

export const fileCompleteSchema = z.object({ file_id: uuid });

export const filesQuery = z.object({ channel_id: uuid.optional() });

const httpsUrl = z.string().trim().max(1000).url('Paste the full meeting link.').refine((u) => u.startsWith('https://'), {
  message: 'The meeting link must start with https://',
});

export const createCallSchema = z.object({
  title: z.string().trim().min(1, 'Give the call a title.').max(200),
  starts_at: z.string().datetime({ offset: true }),
  duration_min: z.number().int().min(5).max(720),
  join_url: httpsUrl,
  notes: z.string().trim().max(1000).nullable().optional(),
});

export const updateCallSchema = createCallSchema
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to change.' });

export const callsQuery = z.object({ upcoming: z.enum(['true', 'false']).optional() });

export const icsQuery = z.object({
  u: uuid,
  exp: z.string().regex(/^\d+$/),
  sig: z.string().min(10).max(200),
});

export const calendarCallbackQuery = z.object({
  code: z.string().min(1).max(2000).optional(),
  state: z.string().min(10).max(200).optional(),
  error: z.string().max(200).optional(),
});

export const calendarConnectSchema = z.object({
  return_to: z.enum(['web', 'app']).optional(),
});
