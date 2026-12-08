import { redis, isRedisConnected } from '../config/redis';
import { AppError } from '../middleware/errorHandler';

const KEY = 'sem:ffmpeg';
const MAX_CONCURRENT = 2;
// Safety expiry in case a process dies while holding a slot.
const TTL_SECONDS = 60;

/**
 * Allow at most two ffmpeg/ffprobe jobs at once. Fails closed: with Redis down or all slots taken
 * the caller gets a 503 and the member can retry. Returns the release function.
 */
export async function acquireMediaSlot(): Promise<() => Promise<void>> {
  const busy = new AppError(503, 'The video checker is busy. Try again in a minute.', 'MEDIA_BUSY');
  if (!isRedisConnected()) throw busy;
  let count: number;
  try {
    count = await redis.incr(KEY);
    await redis.expire(KEY, TTL_SECONDS);
  } catch {
    throw busy;
  }
  if (count > MAX_CONCURRENT) {
    await redis.decr(KEY).catch(() => {});
    throw busy;
  }
  return async () => {
    try {
      const n = await redis.decr(KEY);
      if (n < 0) await redis.del(KEY);
    } catch {
      // The key expires on its own.
    }
  };
}
