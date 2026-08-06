import Redis from 'ioredis';
import { config } from './index';

export const redis = new Redis(config.redis.url, {
  maxRetriesPerRequest: 3,
  retryStrategy(times) {
    if (times > 10) {
      console.warn('Redis: max retries reached, giving up reconnection');
      return null; // Stop retrying
    }
    const delay = Math.min(times * 200, 5000);
    return delay;
  },
  lazyConnect: false,
  enableOfflineQueue: true,
});

let redisConnected = false;

redis.on('connect', () => {
  redisConnected = true;
  console.log('Redis connected');
});

redis.on('error', (err) => {
  if (redisConnected) {
    console.error('Redis error:', err.message);
  }
  // Don't log every retry attempt to avoid spam
});

redis.on('close', () => {
  redisConnected = false;
});

/**
 * Check if Redis is available. Used by services to gracefully
 * skip caching when Redis is down.
 */
export function isRedisConnected(): boolean {
  return redisConnected && redis.status === 'ready';
}

/**
 * Safe Redis GET - returns null if Redis is unavailable.
 */
export async function safeRedisGet(key: string): Promise<string | null> {
  if (!isRedisConnected()) return null;
  try {
    return await redis.get(key);
  } catch {
    return null;
  }
}

/**
 * Safe Redis SET - silently fails if Redis is unavailable.
 */
export async function safeRedisSet(key: string, value: string, mode?: string, duration?: number): Promise<void> {
  if (!isRedisConnected()) return;
  try {
    if (mode === 'EX' && duration) {
      await redis.set(key, value, 'EX', duration);
    } else {
      await redis.set(key, value);
    }
  } catch {
    // Silently fail - caching is non-critical
  }
}
