import { Request, Response, NextFunction } from 'express';
import { redis, isRedisConnected } from '../config/redis';
import { AppError } from './errorHandler';

// INCR the counter and start the window on the first hit. Returns { count, ttl_ms }.
const HIT_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local ttl = redis.call('PTTL', KEYS[1])
return { count, ttl }
`;

function unavailable(): AppError {
  return new AppError(
    503,
    'Limits are temporarily unavailable, so we can\'t take this request. Try again in a minute.',
    'RATE_LIMIT_UNAVAILABLE'
  );
}

/**
 * Count one hit against `key` in a fixed window. Fails closed: if Redis is
 * down or errors, throws 503 instead of letting the request through.
 */
export async function hitWindow(key: string, windowMs: number): Promise<{ count: number; ttlMs: number }> {
  if (!isRedisConnected()) throw unavailable();
  try {
    const [count, ttl] = (await redis.eval(HIT_SCRIPT, 1, key, String(windowMs))) as [number, number];
    return { count, ttlMs: ttl > 0 ? ttl : windowMs };
  } catch {
    throw unavailable();
  }
}

async function undoHit(key: string): Promise<void> {
  try {
    if (isRedisConnected()) await redis.decr(key);
  } catch {
    // The counter expires on its own; an extra counted hit is the safe direction.
  }
}

export interface RedisRateLimitOptions {
  /** Namespace for the Redis key, e.g. "auth". */
  name: string;
  windowMs: number;
  max: number;
  message: string;
  /** Bucket by something other than the client IP, for example the signed-in user. Needs authenticate first. */
  keyBy?: (req: Request) => string;
}

/**
 * Express middleware: fixed-window limit per client IP, stored in Redis.
 * Sets X-RateLimit-* headers. Returns 429 over the limit, 503 if Redis is down.
 */
export function redisRateLimit(options: RedisRateLimitOptions) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const key = `rl:${options.name}:${options.keyBy ? options.keyBy(req) : req.ip}`;
      const { count, ttlMs } = await hitWindow(key, options.windowMs);
      const resetSeconds = Math.ceil(ttlMs / 1000);

      res.setHeader('X-RateLimit-Limit', String(options.max));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, options.max - count)));
      res.setHeader('X-RateLimit-Reset', String(Math.ceil(Date.now() / 1000) + resetSeconds));

      if (count > options.max) {
        res.setHeader('Retry-After', String(resetSeconds));
        return next(new AppError(429, options.message, 'RATE_LIMIT_EXCEEDED'));
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

function utcDay(): string {
  return new Date().toISOString().split('T')[0];
}

/**
 * Use one unit of a per-user daily allowance. `limit` of -1 means unlimited
 * (nothing is counted). Throws 429 over the limit, 503 if Redis is down.
 * Returns a function that gives the unit back if the action then fails.
 */
export async function consumeDaily(
  name: string,
  userId: string,
  limit: number,
  overLimitMessage: string
): Promise<() => Promise<void>> {
  if (limit < 0) return async () => {};

  const key = `daily:${name}:${userId}:${utcDay()}`;
  const { count } = await hitWindow(key, 24 * 60 * 60 * 1000);
  if (count > limit) {
    await undoHit(key);
    throw new AppError(429, overLimitMessage, 'DAILY_LIMIT_REACHED');
  }
  return () => undoHit(key);
}
