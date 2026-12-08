import { Router, Request, Response, NextFunction } from 'express';
import { authenticate, feedRateLimiter, validate } from '../middleware';
import { feedService } from '../feed/feed.service';
import { feedQuerySchema, hideSchema } from '../validators/feed.validators';
import { success } from '../utils/response';

const router = Router();

/**
 * GET /api/v1/feed?cursor=&limit=20&filter=for_you
 * Ranked, interleaved feed of posts, people and crew calls. A cursor pages through a Redis snapshot
 * of about 120 items; cursor is null at the end ("You're caught up").
 */
router.get('/', authenticate, feedRateLimiter, validate(feedQuerySchema, 'query'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const q = req.query as unknown as { cursor?: string; limit: number; filter: 'for_you' | 'following' | 'rising' | 'nearby' };
    return success(res, await feedService.getFeed(req.user!.userId, { cursor: q.cursor, limit: q.limit, filter: q.filter }));
  } catch (err) {
    next(err);
  }
});

/** POST /api/v1/feed/hide  { type, id }  "Not interested". */
router.post('/hide', authenticate, feedRateLimiter, validate(hideSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    await feedService.hide(req.user!.userId, req.body.type, req.body.id);
    return success(res, { hidden: true });
  } catch (err) {
    next(err);
  }
});

export default router;
