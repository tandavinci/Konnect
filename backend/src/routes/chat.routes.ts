import { Router, Request, Response, NextFunction } from 'express';
import { authenticate } from '../middleware';
import { chatService } from '../services/chat.service';
import { success, created } from '../utils/response';
import { AppError } from '../middleware/errorHandler';

const router = Router();

/**
 * POST /api/v1/chat/rooms
 * Create or get a chat room (Hiring Connection).
 * Called when poster clicks "Message" on a public comment.
 */
router.post(
  '/rooms',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { other_user_id, job_id } = req.body;

      if (!other_user_id || !job_id) {
        return next(new AppError(400, 'Pick a person and a job to start a conversation.', 'VALIDATION_ERROR'));
      }

      if (other_user_id === req.user!.userId) {
        return next(new AppError(400, 'You can\'t start a conversation with yourself.', 'SELF_CHAT'));
      }

      const room = await chatService.createRoom(
        req.user!.userId,
        other_user_id,
        job_id,
        req.user!.accountTier
      );

      return created(res, room);
    } catch (err: any) {
      if (err.message && err.message.includes('Free users')) {
        return next(new AppError(403, err.message, 'FORBIDDEN'));
      }
      next(err);
    }
  }
);

/**
 * GET /api/v1/chat/rooms
 * Get all chat rooms for the authenticated user.
 */
router.get(
  '/rooms',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rooms = await chatService.getUserRooms(req.user!.userId);
      return success(res, rooms);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/v1/chat/rooms/:roomId/messages
 * Get message history for a specific chat room.
 * Query: ?limit=50&before=2024-01-01T00:00:00Z
 */
router.get(
  '/rooms/:roomId/messages',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { roomId } = req.params;
      const limit = Math.min(100, parseInt((req.query.limit as string) || '50', 10));
      const before = req.query.before as string | undefined;

      const messages = await chatService.getRoomMessages(roomId, req.user!.userId, limit, before);
      return success(res, messages);
    } catch (err: any) {
      if (err.message && err.message.includes('Not authorized')) {
        return next(new AppError(403, err.message, 'FORBIDDEN'));
      }
      next(err);
    }
  }
);

export default router;
