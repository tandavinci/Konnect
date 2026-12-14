import { query } from '../config/database';
import { redis, safeRedisGet, safeRedisSet } from '../config/redis';
import { AppError } from '../middleware/errorHandler';
import { PaginationParams } from '../utils/pagination';
import { notificationService } from './notification.service';

const RAVE_VELOCITY_GAMMA = 1.5;

export class RaveService {
  /**
   * Give a Rave from one user to another.
   * Enforces one-rave-per-pair via DB unique constraint.
   */
  async giveRave(giverId: string, receiverId: string, context: string = 'Portfolio Appreciation') {
    if (giverId === receiverId) {
      throw new AppError(400, 'You can\'t rave your own profile.', 'SELF_RAVE');
    }

    try {
      const result = await query(
        `WITH shared AS (
           SELECT g.team_id FROM team_members g
           JOIN team_members rc ON rc.team_id = g.team_id AND rc.user_id = $2 AND rc.status = 'active'
           WHERE g.user_id = $1 AND g.status = 'active'
             AND EXISTS (SELECT 1 FROM make_shoot_days d WHERE d.team_id = g.team_id AND d.status = 'shot')
           LIMIT 1
         )
         INSERT INTO raves_log (giver_id, receiver_id, context, verified_shoot, verified_shoot_team_id)
         VALUES ($1, $2, $3, EXISTS (SELECT 1 FROM shared), (SELECT team_id FROM shared))
         RETURNING id, giver_id, receiver_id, context, verified_shoot, created_at`,
        [giverId, receiverId, context]
      );

      // Send notification to receiver
      const giverInfo = await query(`SELECT full_name FROM users WHERE id = $1`, [giverId]);
      const giverName = giverInfo.rows[0]?.full_name || 'Someone';
      notificationService.notifyRaveReceived(receiverId, giverName, giverId).catch(() => {});

      return result.rows[0];
    } catch (err: any) {
      if (err.code === '23505') {
        // unique_violation - already raved this user
        throw new AppError(409, 'You\'ve already raved this person. One Rave per person.', 'DUPLICATE_RAVE');
      }
      if (err.code === '23503') {
        // foreign key violation - user doesn't exist
        throw new AppError(404, 'We couldn\'t find that person.', 'USER_NOT_FOUND');
      }
      throw err;
    }
  }

  /**
   * Tag existing Raves between active members of a team as Verified Shoot.
   * Call when a shoot day of that team becomes 'shot'. Never throws.
   */
  async tagVerifiedShootForTeam(teamId: string): Promise<void> {
    try {
      await query(
        `UPDATE raves_log r SET verified_shoot = true, verified_shoot_team_id = $1
         WHERE r.verified_shoot = false
           AND EXISTS (SELECT 1 FROM team_members m WHERE m.team_id = $1 AND m.user_id = r.giver_id AND m.status = 'active')
           AND EXISTS (SELECT 1 FROM team_members m WHERE m.team_id = $1 AND m.user_id = r.receiver_id AND m.status = 'active')`,
        [teamId]
      );
    } catch (err: any) {
      console.error('Verified Shoot tagging failed:', err.message);
    }
  }

  /**
   * Revoke a Rave previously given.
   */
  async revokeRave(giverId: string, receiverId: string) {
    const result = await query(
      `DELETE FROM raves_log WHERE giver_id = $1 AND receiver_id = $2 RETURNING id`,
      [giverId, receiverId]
    );

    if (result.rowCount === 0) {
      throw new AppError(404, 'We couldn\'t find that Rave.', 'RAVE_NOT_FOUND');
    }

    return { revoked: true };
  }

  /**
   * Get total rave count and recent raves for a user.
   */
  async getUserRaves(userId: string, pagination: PaginationParams) {
    const countResult = await query(
      `SELECT total_raves FROM users WHERE id = $1`,
      [userId]
    );

    if (countResult.rows.length === 0) {
      throw new AppError(404, 'We couldn\'t find that person.', 'USER_NOT_FOUND');
    }

    const ravesResult = await query(
      `SELECT r.id, r.giver_id, r.context, r.verified_shoot, r.created_at,
              u.full_name AS giver_name,
              up.headshot_url AS giver_headshot,
              ct.craft_name AS giver_craft
       FROM raves_log r
       JOIN users u ON u.id = r.giver_id
       LEFT JOIN user_profiles up ON up.user_id = r.giver_id
       LEFT JOIN crafts_taxonomy ct ON ct.id = up.primary_craft_id
       WHERE r.receiver_id = $1
       ORDER BY r.created_at DESC
       LIMIT $2 OFFSET $3`,
      [userId, pagination.limit, pagination.offset]
    );

    return {
      totalRaves: countResult.rows[0].total_raves,
      raves: ravesResult.rows,
    };
  }

  /**
   * Check if a user has already raved another user.
   */
  async hasRaved(giverId: string, receiverId: string): Promise<boolean> {
    const result = await query(
      `SELECT 1 FROM raves_log WHERE giver_id = $1 AND receiver_id = $2`,
      [giverId, receiverId]
    );
    return result.rows.length > 0;
  }

  /**
   * Get the feed of users sorted by Rave Velocity score.
   * Score = total_raves / (hours_since_joined)^gamma
   * Fresh profiles with many raves rank higher.
   */
  async getRaveFeed(pagination: PaginationParams, craftId?: number) {
    const cacheKey = `rave_feed:${craftId || 'all'}:${pagination.page}:${pagination.limit}`;
    const cached = await safeRedisGet(cacheKey);

    if (cached) {
      return JSON.parse(cached);
    }

    let craftFilter = '';
    const params: any[] = [RAVE_VELOCITY_GAMMA, pagination.limit, pagination.offset];

    if (craftId) {
      craftFilter = 'AND up.primary_craft_id = $4';
      params.push(craftId);
    }

    const result = await query(
      `SELECT u.id, u.full_name, u.total_raves, u.created_at,
              up.bio, up.headshot_url, up.portfolio_urls,
              ct.craft_name, ct.department,
              ul.home_city, ul.home_state,
              CASE
                WHEN EXTRACT(EPOCH FROM (NOW() - u.created_at)) / 3600.0 < 1 THEN u.total_raves::float
                ELSE u.total_raves::float / POWER(EXTRACT(EPOCH FROM (NOW() - u.created_at)) / 3600.0, $1)
              END AS velocity_score
       FROM users u
       LEFT JOIN user_profiles up ON up.user_id = u.id
       LEFT JOIN crafts_taxonomy ct ON ct.id = up.primary_craft_id
       LEFT JOIN user_locations ul ON ul.user_id = u.id
       WHERE u.total_raves > 0 ${craftFilter}
       ORDER BY velocity_score DESC
       LIMIT $2 OFFSET $3`,
      params
    );

    const countResult = await query(
      `SELECT COUNT(*) FROM users u
       LEFT JOIN user_profiles up ON up.user_id = u.id
       WHERE u.total_raves > 0 ${craftFilter ? 'AND up.primary_craft_id = $1' : ''}`,
      craftId ? [craftId] : []
    );

    const response = {
      data: result.rows,
      total: parseInt(countResult.rows[0].count, 10),
    };

    // Cache for 5 minutes
    await safeRedisSet(cacheKey, JSON.stringify(response), 'EX', 300);

    return response;
  }

  /**
   * Get top raved users (leaderboard).
   */
  async getLeaderboard(limit: number = 10) {
    const cacheKey = `rave_leaderboard:${limit}`;
    const cached = await safeRedisGet(cacheKey);

    if (cached) {
      return JSON.parse(cached);
    }

    const result = await query(
      `SELECT u.id, u.full_name, u.total_raves,
              ct.craft_name, ct.department,
              up.headshot_url,
              ul.home_city
       FROM users u
       LEFT JOIN user_profiles up ON up.user_id = u.id
       LEFT JOIN crafts_taxonomy ct ON ct.id = up.primary_craft_id
       LEFT JOIN user_locations ul ON ul.user_id = u.id
       ORDER BY u.total_raves DESC
       LIMIT $1`,
      [limit]
    );

    // Cache for 10 minutes
    await safeRedisSet(cacheKey, JSON.stringify(result.rows), 'EX', 600);

    return result.rows;
  }
}

export const raveService = new RaveService();

