import { z } from 'zod';

export const startVerificationSchema = z.object({ consent: z.literal(true, { errorMap: () => ({ message: 'Agree to the purpose before we start.' }) }) }).strict();

export const stubCompleteSchema = z.object({ outcome: z.enum(['verified', 'rejected']).default('verified') }).strict();
