import { query } from '../config/database';
import { PaginationParams } from '../utils/pagination';
import { pushService } from './push.service';

// Lazy import to avoid circular dependency with socket server
let _getIO: (() => import('socket.io').Server) | null = null;

function getIO() {
  if (!_getIO) {
    _getIO = require('./chat.service').getIO;
  }
  return _getIO!();
}

export type NotificationType =
  | 'rave_received'
  | 'comment_on_job'
  | 'message_received'
  | 'CREW_CALL_INVITE'       // a crew call matched you
  | 'CREW_CALL_APPLICATION'  // someone applied to your crew call
  | 'CREW_CALL_ACCEPTED'     // your application was accepted
  | 'CREW_CALL_REJECTED'     // your application was declined
  | 'TEAM_FORMED'            // you are on a newly formed team
  | 'TEAM_MEMBER_ADDED'      // you were added to an existing team
  | 'NEW_FOLLOWER'           // a verified member followed you
  | 'POST_COMMENT_RECEIVED'  // someone commented on your post
  | 'MAKE_TASK_ASSIGNED'     // a Make task was assigned to you
  | 'MAKE_SHOOT_DAY_CHANGED'  // a shoot day on your team changed
  | 'MAKE_CALL_SHEET_PUBLISHED' // a call sheet was published or republished
  | 'MAKE_FILE_SHARED'       // someone shared a file with the team
  | 'MAKE_CALL_SCHEDULED'    // a team call was scheduled, moved or cancelled
  | 'MAKE_MENTION'           // someone @mentioned you in a channel
  | 'TEAM_CALLSHEET'         // the owner pinned a call-sheet card
  | 'TEAM_GEAR_REQUEST'      // someone broadcast an urgent kit need
  | 'PACKAGE_INVITE'         // a producer invited you to one of your crew packages
  | 'CREW_CALL_EMERGENCY';    // urgent next-24h dispatch to Available Today crew within 25 km

// Types that also go out as an Expo push so closed apps get the alert.
const PUSH_TYPES: ReadonlySet<NotificationType> = new Set<NotificationType>([
  'CREW_CALL_INVITE',
  'CREW_CALL_APPLICATION',
  'CREW_CALL_ACCEPTED',
  'CREW_CALL_REJECTED',
  'TEAM_FORMED',
  'TEAM_MEMBER_ADDED',
  'NEW_FOLLOWER',
  'POST_COMMENT_RECEIVED',
  'MAKE_TASK_ASSIGNED',
  'MAKE_SHOOT_DAY_CHANGED',
  'MAKE_CALL_SHEET_PUBLISHED',
  'MAKE_FILE_SHARED',
  'MAKE_CALL_SCHEDULED',
  'MAKE_MENTION',
  'TEAM_GEAR_REQUEST',
  'PACKAGE_INVITE',
  'CREW_CALL_EMERGENCY',
]);

interface CreateNotificationParams {
  userId: string;
  type: NotificationType;
  title: string;
  body?: string;
  data?: Record<string, any>;
}

export class NotificationService {
  /**
   * Create a notification and push it via WebSocket in real-time.
   */
  async create(params: CreateNotificationParams) {
    const { userId, type, title, body, data } = params;

    const result = await query(
      `INSERT INTO notifications (user_id, type, title, body, data)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [userId, type, title, body || null, JSON.stringify(data || {})]
    );

    const notification = result.rows[0];

    // Push real-time notification via Socket.io
    try {
      const io = getIO();
      io.to(`user:${userId}`).emit('notification', notification);
    } catch {
      // Socket not initialized (e.g., during tests) — skip
    }

    if (PUSH_TYPES.has(type)) {
      // Fire and forget: pushService records failures in push_deliveries and never throws
      void pushService.sendToUser(userId, {
        title,
        body,
        notificationId: notification.id,
        urgent: type === 'CREW_CALL_EMERGENCY',
        data: { ...(data || {}), type },
      });
    }

    return notification;
  }

  /**
   * Get notifications for a user with pagination.
   */
  async getUserNotifications(userId: string, pagination: PaginationParams) {
    const countResult = await query(
      `SELECT COUNT(*) FROM notifications WHERE user_id = $1`,
      [userId]
    );

    const result = await query(
      `SELECT * FROM notifications
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT $2 OFFSET $3`,
      [userId, pagination.limit, pagination.offset]
    );

    return {
      data: result.rows,
      total: parseInt(countResult.rows[0].count, 10),
    };
  }

  /**
   * Get unread notification count.
   */
  async getUnreadCount(userId: string): Promise<number> {
    const result = await query(
      `SELECT COUNT(*) FROM notifications WHERE user_id = $1 AND read_at IS NULL`,
      [userId]
    );
    return parseInt(result.rows[0].count, 10);
  }

  /**
   * Mark a single notification as read.
   */
  async markAsRead(notificationId: string, userId: string) {
    const result = await query(
      `UPDATE notifications SET read_at = NOW()
       WHERE id = $1 AND user_id = $2 AND read_at IS NULL
       RETURNING id`,
      [notificationId, userId]
    );
    return result.rowCount! > 0;
  }

  /**
   * Mark all notifications as read for a user.
   */
  async markAllAsRead(userId: string) {
    await query(
      `UPDATE notifications SET read_at = NOW() WHERE user_id = $1 AND read_at IS NULL`,
      [userId]
    );
    return { success: true };
  }

  // --- Convenience methods for specific notification types ---

  /**
   * Notify a user they received a Rave.
   */
  async notifyRaveReceived(receiverId: string, giverName: string, giverId: string) {
    return this.create({
      userId: receiverId,
      type: 'rave_received',
      title: 'New Rave',
      body: `${giverName} gave you a Rave.`,
      data: { fromUserId: giverId },
    });
  }

  /**
   * Notify a job poster that someone commented on their posting.
   */
  async notifyCommentOnJob(posterId: string, commenterName: string, commenterId: string, jobId: string, jobTitle: string) {
    return this.create({
      userId: posterId,
      type: 'comment_on_job',
      title: 'New pitch on your job',
      body: `${commenterName} pitched on "${jobTitle}".`,
      data: { fromUserId: commenterId, jobId },
    });
  }
}

export const notificationService = new NotificationService();

