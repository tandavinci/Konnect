import { z } from 'zod';

export const teamIdParamsSchema = z.object({
  teamId: z.guid('Invalid team ID'),
});

export const teamMemberParamsSchema = z.object({
  teamId: z.guid('Invalid team ID'),
  userId: z.guid('Invalid user ID'),
});

export const teamMessageParamsSchema = z.object({
  teamId: z.guid('Invalid team ID'),
  messageId: z.guid('Invalid message ID'),
});

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD');

export const createTeamSchema = z.object({
  name: z.string().trim().min(2).max(255),
  description: z.string().max(5000).optional(),
  crew_call_id: z.guid().optional(),
  project_start: isoDate.optional(),
  project_end: isoDate.optional(),
  location: z.string().max(255).optional(),
  member_ids: z
    .array(
      z.object({
        user_id: z.guid(),
        role: z.string().trim().min(1).max(100),
      })
    )
    .max(100)
    .optional(),
});

export const createTeamFromCrewCallSchema = z.object({
  crew_call_id: z.guid('Invalid crew call ID'),
  team_name: z.string().trim().min(2).max(255).optional(),
});

export const teamMessageSchema = z.object({
  message_text: z.string().trim().min(1, 'Write a message before sending.').max(4000),
  channel_id: z.guid().optional(),
});

export const teamMessagesQuerySchema = z.object({
  limit: z.string().regex(/^\d+$/).optional(),
  before: z.string().datetime({ offset: true }).optional(),
  channel_id: z.guid().optional(),
});

export const addTeamMemberSchema = z.object({
  user_id: z.guid('Invalid user ID'),
  role: z.string().trim().min(1).max(100).optional(),
});
