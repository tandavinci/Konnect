import { z } from 'zod';

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD')
  .refine((s) => !Number.isNaN(Date.parse(s)), 'Not a real date');

const tagList = z.array(z.string().trim().min(1).max(100)).max(30);
export const PROJECT_TYPES = ['Commercial', 'Feature', 'Music Video', 'OTT', 'Short'] as const;
export const PERKS = ['travel', 'food', 'stay'] as const;
export const BRIEF_MIMES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'] as const;
export const MAX_BRIEF_BYTES = 15 * 1024 * 1024;
export const MAX_SCREENING_QUESTIONS = 3;
const perkList = z.array(z.enum(PERKS)).max(3).refine((a) => new Set(a).size === a.length, 'List each perk once');
/** Brief fields shared by crew calls and jobs (all optional). */
export const briefFields = {
  project_type: z.enum(PROJECT_TYPES).optional(),
  shift_hours: z.union([z.literal(8), z.literal(12)], { error: 'Shift length is 8 or 12 hours' }).optional(),
  overtime_policy: z.string().trim().max(500).optional(),
  perks: perkList.optional(),
};
const screeningQuestion = z.object({ text: z.string().trim().min(3, 'Write the question out').max(200) });
const screeningQuestions = z
  .array(screeningQuestion, { error: 'Screening questions must be a list' })
  .max(MAX_SCREENING_QUESTIONS, `Ask at most ${MAX_SCREENING_QUESTIONS} screening questions`);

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
    ...briefFields,
    production_gear: tagList.optional(),
    screening_questions: screeningQuestions.optional(),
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
  id: z.guid('Invalid ID'),
});

export const applicationIdParamsSchema = z.object({
  appId: z.guid('Invalid application ID'),
});

export const applyToCrewCallSchema = z.object({
  day_rate: z.string().trim().max(50).optional(),
  note: z.string().max(1000).optional(),
  answers: z.array(z.object({ question_id: z.string().min(1).max(20), answer: z.string().trim().max(1000) })).max(MAX_SCREENING_QUESTIONS).optional(),
});

export const respondToApplicationSchema = z.object({
  accept: z.boolean({ error: (issue) => (issue.input === undefined ? 'Say whether to accept or decline' : 'accept must be true or false') }),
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
    ...briefFields,
    production_gear: tagList.optional(),
    screening_questions: screeningQuestions.optional(),
  })
  .refine((d) => !d.start_date || !d.end_date || d.start_date <= d.end_date, {
    message: 'The end date can\'t be before the start date',
    path: ['end_date'],
  })
  .refine((d) => (d.latitude === undefined) === (d.longitude === undefined), {
    message: 'Send both latitude and longitude, or neither',
    path: ['latitude'],
  });export const briefInitSchema = z.object({
  name: z.string().trim().min(1).max(200),
  mime: z.enum(BRIEF_MIMES, { error: 'Attach a PDF, PNG, JPEG or WebP file' }),
  bytes: z.number().int().positive().max(MAX_BRIEF_BYTES, 'The limit for a brief file is 15 MB'),
});
export const briefCompleteSchema = z.object({
  key: z.string().min(10).max(500),
  name: z.string().trim().min(1).max(200),
  mime: z.enum(BRIEF_MIMES),
});

