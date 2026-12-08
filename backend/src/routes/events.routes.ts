import { Router, Request, Response, NextFunction } from 'express';
import { authenticate, validate } from '../middleware';
import { AppError } from '../middleware/errorHandler';
import { redisRateLimit } from '../middleware/redisRateLimit';
import { eventsService } from '../services/events.service';
import { eventsBodySchema } from '../validators/events.validators';
import { success } from '../utils/response';

const router = Router();
const MAX_BODY_BYTES = 10 * 1024;

// 30 requests a minute per member. Fails closed: with Redis down the batch is refused, not waved through.
const eventsLimiter = redisRateLimit({
  name: 'events',
  windowMs: 60_000,
  max: 30,
  message: 'Too many activity updates. They will send again in a moment.',
  keyBy: (req) => req.user?.userId ?? req.ip ?? 'anonymous',
});

function limitSize(req: Request, _res: Response, next: NextFunction) {
  const length = Number(req.headers['content-length'] ?? 0);
  if (length > MAX_BODY_BYTES) return next(new AppError(413, 'That activity batch is too large.', 'PAYLOAD_TOO_LARGE'));
  next();
}

/**
 * POST /api/v1/events  { events: [{ id, type, target_type, target_id, value? }] }  (max 50 events, 10 KB)
 * Without tracking consent only explicit actions are kept; impression, dwell and skip are dropped.
 */
router.post('/', authenticate, eventsLimiter, limitSize, validate(eventsBodySchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await eventsService.ingest(req.user!.userId, req.body.events));
  } catch (err) {
    next(err);
  }
});

export default router;
