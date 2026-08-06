import { Router, Request, Response, NextFunction } from 'express';
import { authenticate, validate } from '../middleware';
import { raveService } from '../services/rave.service';
import { giveRaveSchema, raveParamsSchema, userIdParamsSchema, raveFeedQuerySchema } from '../validators/rave.validators';
import { success, created } from '../utils/response';
import { parsePagination, paginatedResponse } from '../utils/pagination';

const router = Router();

/**
 * POST /api/v1/raves/:receiverId
 * Give a Rave to another user's profile.
 */
router.post(
  '/:receiverId',
  authenticate,
  validate(raveParamsSchema, 'params'),
  validate(giveRaveSchema, 'body'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const giverId = req.user!.userId;
      const { receiverId } = req.params;
      const { context } = req.body;

      const rave = await raveService.giveRave(giverId, receiverId, context);
      return created(res, rave);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * DELETE /api/v1/raves/:receiverId
 * Revoke a previously given Rave.
 */
router.delete(
  '/:receiverId',
  authenticate,
  validate(raveParamsSchema, 'params'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const giverId = req.user!.userId;
      const { receiverId } = req.params;

      const result = await raveService.revokeRave(giverId, receiverId);
      return success(res, result);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/v1/raves/check/:receiverId
 * Check if current user has already raved another user.
 */
router.get(
  '/check/:receiverId',
  authenticate,
  validate(raveParamsSchema, 'params'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const giverId = req.user!.userId;
      const { receiverId } = req.params;

      const hasRaved = await raveService.hasRaved(giverId, receiverId);
      return success(res, { hasRaved });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/v1/raves/user/:userId
 * Get all raves received by a user with giver details.
 */
router.get(
  '/user/:userId',
  validate(userIdParamsSchema, 'params'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId } = req.params;
      const pagination = parsePagination(req.query as any);

      const { totalRaves, raves } = await raveService.getUserRaves(userId, pagination);

      return success(res, paginatedResponse(raves, totalRaves, pagination));
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/v1/raves/feed
 * Get the Rave Velocity-ranked feed of filmmakers.
 * Query: ?page=1&limit=20&craft_id=3
 */
router.get(
  '/feed',
  validate(raveFeedQuerySchema, 'query'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const pagination = parsePagination(req.query as any);
      const craftId = req.query.craft_id ? parseInt(req.query.craft_id as string, 10) : undefined;

      const { data, total } = await raveService.getRaveFeed(pagination, craftId);
      return success(res, paginatedResponse(data, total, pagination));
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/v1/raves/leaderboard
 * Get top raved filmmakers.
 */
router.get(
  '/leaderboard',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const limit = Math.min(50, parseInt((req.query.limit as string) || '10', 10));
      const leaderboard = await raveService.getLeaderboard(limit);
      return success(res, leaderboard);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
