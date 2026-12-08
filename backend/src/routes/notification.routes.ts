import { Router, Request, Response, NextFunction } from 'express';
import { authenticate, validate } from '../middleware';
import { notificationService } from '../services/notification.service';
import { pushService } from '../services/push.service';
import { registerPushTokenSchema, removePushTokenSchema } from '../validators/notification.validators';
import { success } from '../utils/response';
import { parsePagination, paginatedResponse } from '../utils/pagination';

const router = Router();

/**
 * GET /api/v1/notifications
 * Get the current user's notifications.
 */
router.get(
  '/',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const pagination = parsePagination(req.query as any);
      const { data, total } = await notificationService.getUserNotifications(req.user!.userId, pagination);
      return success(res, paginatedResponse(data, total, pagination));
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/v1/notifications/unread-count
 * Get unread notification count (for badge display).
 */
router.get(
  '/unread-count',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const count = await notificationService.getUnreadCount(req.user!.userId);
      return success(res, { unread_count: count });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * PATCH /api/v1/notifications/:id/read
 * Mark a single notification as read.
 */
router.patch(
  '/:id/read',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await notificationService.markAsRead(req.params.id, req.user!.userId);
      return success(res, { read: true });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/notifications/read-all
 * Mark all notifications as read.
 */
router.post(
  '/read-all',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await notificationService.markAllAsRead(req.user!.userId);
      return success(res, { success: true });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/notifications/token
 * Register (or refresh) this device's Expo push token for the current user.
 */
router.post(
  '/token',
  authenticate,
  validate(registerPushTokenSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const saved = await pushService.registerToken(req.user!.userId, req.body.token, req.body.platform);
      return success(res, saved);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * DELETE /api/v1/notifications/token
 * Unregister this device's push token (called on logout).
 */
router.delete(
  '/token',
  authenticate,
  validate(removePushTokenSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const removed = await pushService.removeToken(req.user!.userId, req.body.token);
      return success(res, { removed });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
