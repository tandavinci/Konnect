import { ApiError } from './api';

/** Plain-English message for a failed request. Server messages are shown as-is. */
export function errorText(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof TypeError || (err instanceof Error && /fetch|network|json/i.test(err.message))) {
    return "Can't reach the server. Check your connection and try again.";
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}
