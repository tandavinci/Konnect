import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authenticate, validate } from '../middleware';
import { requireVerified } from '../middleware/requireVerified';
import { followService } from '../services/follow.service';
import { success } from '../utils/response';

const router = Router();
const userIdParam = z.object({ userId: z.string().uuid() });

/** GET /api/v1/follows/:userId  Counts for a person and whether the caller follows them. */
router.get('/:userId', authenticate, validate(userIdParam, 'params'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await followService.state(req.user!.userId, req.params.userId));
  } catch (err) {
    next(err);
  }
});

/** POST /api/v1/follows/:userId  Follow. Verified members only (live database check). */
router.post('/:userId', authenticate, requireVerified, validate(userIdParam, 'params'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await followService.follow(req.user!.userId, req.params.userId));
  } catch (err) {
    next(err);
  }
});

/** DELETE /api/v1/follows/:userId  Unfollow. Anyone can undo a follow. */
router.delete('/:userId', authenticate, validate(userIdParam, 'params'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await followService.unfollow(req.user!.userId, req.params.userId));
  } catch (err) {
    next(err);
  }
});

export default router;
