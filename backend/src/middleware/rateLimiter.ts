import rateLimit from 'express-rate-limit';
import { config } from '../config';
import { redisRateLimit } from './redisRateLimit';

// Real mode: all limits live in Redis and fail closed (503) when Redis is down.
export const globalRateLimiter = redisRateLimit({
  name: 'global',
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.maxRequests,
  message: 'Slow down a little. Try again in a minute.',
});

// Stricter limiter for sign-in and registration
export const authRateLimiter = redisRateLimit({
  name: 'auth',
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Too many sign-in attempts. Wait a few minutes and try again.',
});

// Refresh is called automatically by clients, so the cap is higher than for sign-in
export const refreshRateLimiter = redisRateLimit({
  name: 'refresh',
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: 'Too many session refreshes. Wait a few minutes and try again.',
});

// Feed reads: higher than the IP limit because scrolling pages through a snapshot, bucketed per signed-in user.
// Still fails closed (503) when Redis is down. Mount it after authenticate.
export const feedRateLimiter = redisRateLimit({
  name: 'feed',
  windowMs: 15 * 60 * 1000,
  max: 300,
  message: 'You are refreshing the feed very fast. Give it a minute.',
  keyBy: (req) => req.user?.userId ?? req.ip ?? 'anonymous',
});

// Demo mode only (no Redis): in-memory limiter. Never used in real mode.
export const demoRateLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.maxRequests,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Slow down a little. Try again in a minute.',
    },
  },
});
