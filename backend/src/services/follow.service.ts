import { query } from '../config/database';
import { AppError } from '../middleware/errorHandler';
import { notificationService } from './notification.service';

export interface FollowState {
  following: boolean;
  follower_count: number;
  following_count: number;
}

export class FollowService {
  async state(viewerId: string | null, userId: string): Promise<FollowState> {
    const r = await query(
      `SELECT
         (SELECT COUNT(*)::int FROM follows WHERE followee_id = $2) AS follower_count,
         (SELECT COUNT(*)::int FROM follows WHERE follower_id = $2) AS following_count,
         EXISTS (SELECT 1 FROM follows WHERE follower_id = $1 AND followee_id = $2) AS following`,
      [viewerId, userId]
    );
    return r.rows[0];
  }

  /** Idempotent. The caller has already passed requireVerified. */
  async follow(followerId: string, followeeId: string): Promise<FollowState> {
    if (followerId === followeeId) throw new AppError(400, 'You can\'t follow yourself.', 'CANNOT_FOLLOW_SELF');
    const target = await query(`SELECT 1 FROM users WHERE id = $1`, [followeeId]);
    if (target.rows.length === 0) throw new AppError(404, 'We couldn\'t find that person.', 'NOT_FOUND');
    const inserted = await query(
      `INSERT INTO follows (follower_id, followee_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING follower_id`,
      [followerId, followeeId]
    );
    if (inserted.rows.length > 0) {
      const who = await query(`SELECT full_name FROM users WHERE id = $1`, [followerId]);
      void notificationService
        .create({
          userId: followeeId,
          type: 'NEW_FOLLOWER',
          title: 'New follower',
          body: `${who.rows[0]?.full_name ?? 'Someone'} started following you.`,
          data: { follower_id: followerId },
        })
        .catch(() => {});
    }
    return this.state(followerId, followeeId);
  }

  async unfollow(followerId: string, followeeId: string): Promise<FollowState> {
    await query(`DELETE FROM follows WHERE follower_id = $1 AND followee_id = $2`, [followerId, followeeId]);
    return this.state(followerId, followeeId);
  }
}

export const followService = new FollowService();
