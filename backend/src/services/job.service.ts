import { query } from '../config/database';
import { AppError } from '../middleware/errorHandler';
import { AuthPayload } from '../middleware/auth';
import { PaginationParams } from '../utils/pagination';
import { notificationService } from './notification.service';
import { userService } from './user.service';
import { consumeDaily } from '../middleware/redisRateLimit';

// Daily allowances. -1 means unlimited.
const JOB_POSTS_PER_DAY_FREE = 10;       // Free users with >= 5 Raves
const COMMENTS_PER_DAY_FREE_LOW = 5;     // Free users with < 5 Raves
const COMMENTS_PER_DAY_FREE_HIGH = 15;   // Free users with >= 5 Raves

export class JobService {
  /**
   * Shield Check: Determines if a user can post a job.
   * Pro/Studio tiers bypass. Free users need >= 5 raves.
   * Tier and Rave count come from the database, not the JWT.
   * Returns a function that gives the daily allowance back if the insert fails.
   */
  private async checkJobPostAllowed(userId: string): Promise<() => Promise<void>> {
    const shield = await userService.getLiveShield(userId);

    // Pro/Studio always allowed, no daily cap
    if (shield.accountTier > 0) return async () => {};

    // Free user must have >= 5 raves
    if (shield.totalRaves < 5) {
      throw new AppError(
        403,
        'You need 5 Raves to post a job. Collect Raves on your work, or upgrade to Pro.',
        'INSUFFICIENT_RAVES'
      );
    }

    return consumeDaily(
      'job_posts',
      userId,
      JOB_POSTS_PER_DAY_FREE,
      'You\'ve posted 10 jobs today. Try again tomorrow, or upgrade to Pro for no limit.'
    );
  }

  /**
   * Use one of today's pitch allowances, based on tier and Rave count read live.
   */
  private async consumeCommentAllowance(userId: string): Promise<() => Promise<void>> {
    const shield = await userService.getLiveShield(userId);

    // Pro/Studio: unlimited
    if (shield.accountTier > 0) return async () => {};

    const limit = shield.totalRaves >= 5 ? COMMENTS_PER_DAY_FREE_HIGH : COMMENTS_PER_DAY_FREE_LOW;
    return consumeDaily(
      'comments',
      userId,
      limit,
      `You've used all ${limit} pitches for today. Collect more Raves for a higher limit, or upgrade to Pro.`
    );
  }

  /**
   * Create a new job posting with shield check.
   */
  async createJob(
    user: AuthPayload,
    data: {
      title: string; description: string; target_craft_id: number; location?: string; budget_range?: string;
      project_type?: string; shift_hours?: number; overtime_policy?: string; perks?: string[];
    }
  ) {
    const refund = await this.checkJobPostAllowed(user.userId);

    try {
      const result = await query(
        `INSERT INTO job_postings (poster_id, target_craft_id, title, description, location, budget_range,
                                   project_type, shift_hours, overtime_policy, perks)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING *`,
        [
          user.userId, data.target_craft_id, data.title, data.description, data.location || null, data.budget_range || null,
          data.project_type || null, data.shift_hours || null, data.overtime_policy || null, data.perks || [],
        ]
      );
      return result.rows[0];
    } catch (err) {
      await refund();
      throw err;
    }
  }

  /**
   * Get all job postings with pagination and optional filters.
   */
  async getJobs(pagination: PaginationParams, filters?: { craft_id?: number; status?: string; poster_id?: string }) {
    let whereClause = 'WHERE 1=1';
    const params: any[] = [];
    let paramIndex = 1;

    if (filters?.craft_id) {
      whereClause += ` AND jp.target_craft_id = $${paramIndex++}`;
      params.push(filters.craft_id);
    }
    if (filters?.status) {
      whereClause += ` AND jp.status = $${paramIndex++}`;
      params.push(filters.status);
    }
    if (filters?.poster_id) {
      whereClause += ` AND jp.poster_id = $${paramIndex++}`;
      params.push(filters.poster_id);
    }

    const countResult = await query(
      `SELECT COUNT(*) FROM job_postings jp ${whereClause}`,
      params
    );

    const dataResult = await query(
      `SELECT jp.*, 
              u.full_name AS poster_name, u.total_raves AS poster_raves,
              ct.craft_name AS target_craft, ct.department,
              (SELECT COUNT(*) FROM public_comments pc WHERE pc.job_id = jp.id) AS comment_count
       FROM job_postings jp
       JOIN users u ON u.id = jp.poster_id
       LEFT JOIN crafts_taxonomy ct ON ct.id = jp.target_craft_id
       ${whereClause}
       ORDER BY jp.created_at DESC
       LIMIT $${paramIndex++} OFFSET $${paramIndex++}`,
      [...params, pagination.limit, pagination.offset]
    );

    return {
      data: dataResult.rows,
      total: parseInt(countResult.rows[0].count, 10),
    };
  }

  /**
   * Get a single job posting by ID with full details.
   */
  async getJobById(jobId: string) {
    const result = await query(
      `SELECT jp.*,
              u.full_name AS poster_name, u.total_raves AS poster_raves, u.account_tier AS poster_tier,
              up.headshot_url AS poster_headshot,
              ct.craft_name AS target_craft, ct.department
       FROM job_postings jp
       JOIN users u ON u.id = jp.poster_id
       LEFT JOIN user_profiles up ON up.user_id = jp.poster_id
       LEFT JOIN crafts_taxonomy ct ON ct.id = jp.target_craft_id
       WHERE jp.id = $1`,
      [jobId]
    );

    if (result.rows.length === 0) {
      throw new AppError(404, 'This job was closed or removed.', 'NOT_FOUND');
    }

    return result.rows[0];
  }

  /**
   * Update job posting status (only by poster).
   */
  async updateJob(jobId: string, userId: string, data: { title?: string; description?: string; status?: string }) {
    // Verify ownership
    const job = await query(`SELECT poster_id FROM job_postings WHERE id = $1`, [jobId]);
    if (job.rows.length === 0) {
      throw new AppError(404, 'This job was closed or removed.', 'NOT_FOUND');
    }
    if (job.rows[0].poster_id !== userId) {
      throw new AppError(403, 'You can only edit jobs you posted.', 'FORBIDDEN');
    }

    const updates: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (data.title) {
      updates.push(`title = $${paramIndex++}`);
      params.push(data.title);
    }
    if (data.description) {
      updates.push(`description = $${paramIndex++}`);
      params.push(data.description);
    }
    if (data.status) {
      updates.push(`status = $${paramIndex++}`);
      params.push(data.status);
    }
    updates.push(`updated_at = NOW()`);

    params.push(jobId);

    const result = await query(
      `UPDATE job_postings SET ${updates.join(', ')} WHERE id = $${paramIndex} RETURNING *`,
      params
    );

    return result.rows[0];
  }

  /**
   * Add a public comment/pitch to a job posting.
   */
  async addComment(user: AuthPayload, jobId: string, commentText: string) {
    // Verify job exists and is open
    const job = await query(`SELECT id, status, poster_id FROM job_postings WHERE id = $1`, [jobId]);
    if (job.rows.length === 0) {
      throw new AppError(404, 'This job was closed or removed.', 'NOT_FOUND');
    }
    if (job.rows[0].status !== 'OPEN') {
      throw new AppError(400, 'This job is closed, so it is not taking pitches anymore.', 'JOB_CLOSED');
    }
    if (job.rows[0].poster_id === user.userId) {
      throw new AppError(400, 'You can\'t pitch on your own job.', 'SELF_COMMENT');
    }

    // Check and use today's allowance (live tier and Raves)
    const refund = await this.consumeCommentAllowance(user.userId);

    let result;
    try {
      result = await query(
        `INSERT INTO public_comments (job_id, commenter_id, comment_text)
         VALUES ($1, $2, $3)
         RETURNING *`,
        [jobId, user.userId, commentText]
      );
    } catch (err) {
      await refund();
      throw err;
    }

    // Notify job poster about the new pitch
    if (job.rows[0].poster_id !== user.userId) {
      const commenterInfo = await query(`SELECT full_name FROM users WHERE id = $1`, [user.userId]);
      const commenterName = commenterInfo.rows[0]?.full_name || 'Someone';
      const jobInfo = await query(`SELECT title FROM job_postings WHERE id = $1`, [jobId]);
      const jobTitle = jobInfo.rows[0]?.title || 'your job';
      notificationService.notifyCommentOnJob(
        job.rows[0].poster_id, commenterName, user.userId, jobId, jobTitle
      ).catch(() => {});
    }

    return result.rows[0];
  }

  /**
   * Get all comments for a job posting with commenter badges.
   */
  async getComments(jobId: string, pagination: PaginationParams) {
    const countResult = await query(
      `SELECT COUNT(*) FROM public_comments WHERE job_id = $1`,
      [jobId]
    );

    const result = await query(
      `SELECT pc.id, pc.comment_text, pc.created_at,
              u.id AS commenter_id, u.full_name AS commenter_name, u.total_raves AS commenter_raves,
              ct.craft_name AS commenter_craft,
              ul.home_city AS commenter_city,
              up.headshot_url AS commenter_headshot
       FROM public_comments pc
       JOIN users u ON u.id = pc.commenter_id
       LEFT JOIN user_profiles up ON up.user_id = pc.commenter_id
       LEFT JOIN crafts_taxonomy ct ON ct.id = up.primary_craft_id
       LEFT JOIN user_locations ul ON ul.user_id = pc.commenter_id
       WHERE pc.job_id = $1
       ORDER BY pc.created_at DESC
       LIMIT $2 OFFSET $3`,
      [jobId, pagination.limit, pagination.offset]
    );

    return {
      data: result.rows,
      total: parseInt(countResult.rows[0].count, 10),
    };
  }

  /**
   * Delete a comment (only by commenter or job poster).
   */
  async deleteComment(commentId: string, userId: string) {
    const comment = await query(
      `SELECT pc.commenter_id, jp.poster_id
       FROM public_comments pc
       JOIN job_postings jp ON jp.id = pc.job_id
       WHERE pc.id = $1`,
      [commentId]
    );

    if (comment.rows.length === 0) {
      throw new AppError(404, 'We couldn\'t find that pitch.', 'NOT_FOUND');
    }

    const { commenter_id, poster_id } = comment.rows[0];
    if (userId !== commenter_id && userId !== poster_id) {
      throw new AppError(403, 'You can only delete your own pitches, or pitches on jobs you posted.', 'FORBIDDEN');
    }

    await query(`DELETE FROM public_comments WHERE id = $1`, [commentId]);
    return { deleted: true };
  }
}

export const jobService = new JobService();

