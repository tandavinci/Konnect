import { z } from 'zod';

const expoToken = z
  .string()
  .trim()
  .regex(/^Expo(nent)?PushToken\[[^\]\s]+\]$/, 'Not a valid Expo push token');

export const registerPushTokenSchema = z.object({
  token: expoToken,
  platform: z.enum(['ios', 'android', 'web']).default('android'),
});

export const removePushTokenSchema = z.object({
  token: expoToken,
});
