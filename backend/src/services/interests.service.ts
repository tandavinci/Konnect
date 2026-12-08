import { pool, query } from '../config/database';
import { redis, isRedisConnected } from '../config/redis';
import { AppError } from '../middleware/errorHandler';

export interface Interest {
  id: number;
  slug: string;
  label: string;
  kind: 'craft' | 'genre' | 'topic' | 'format';
  craft_id: number | null;
}

const CACHE_KEY = 'interests:list:v1';
const CACHE_TTL_SECONDS = 60 * 60;

export class InterestsService {
  /** Every interest, ordered by kind then sort_order. Cached in Redis for an hour; the list is public. */
  async list(): Promise<Interest[]> {
    if (isRedisConnected()) {
      try {
        const cached = await redis.get(CACHE_KEY);
        if (cached) return JSON.parse(cached);
      } catch {
        // A cache miss is the safe direction. Fall through to the database.
      }
    }
    const result = await query(
      `SELECT id, slug, label, kind, craft_id FROM interests
       ORDER BY CASE kind WHEN 'craft' THEN 1 WHEN 'genre' THEN 2 WHEN 'topic' THEN 3 ELSE 4 END, sort_order, id`
    );
    if (isRedisConnected()) {
      try {
        await redis.set(CACHE_KEY, JSON.stringify(result.rows), 'EX', CACHE_TTL_SECONDS);
      } catch {
        // ignore cache write failure
      }
    }
    return result.rows;
  }

  async forUser(userId: string): Promise<Interest[]> {
    const result = await query(
      `SELECT i.id, i.slug, i.label, i.kind, i.craft_id
       FROM user_interests ui JOIN interests i ON i.id = ui.interest_id
       WHERE ui.user_id = $1
       ORDER BY i.kind, i.sort_order, i.id`,
      [userId]
    );
    return result.rows;
  }

  /** Replace the user's onboarding picks in one transaction and mark the picker as done. */
  async replaceForUser(userId: string, interestIds: number[]): Promise<Interest[]> {
    const unique = Array.from(new Set(interestIds));
    if (unique.length < 3 || unique.length > 10) {
      throw new AppError(400, 'Pick between 3 and 10 different interests.', 'VALIDATION_ERROR');
    }
    const found = await query(`SELECT id FROM interests WHERE id = ANY($1::int[])`, [unique]);
    if (found.rows.length !== unique.length) {
      throw new AppError(400, 'One of those interests is not on the list.', 'INVALID_INTEREST');
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`DELETE FROM user_interests WHERE user_id = $1 AND source = 'onboarding'`, [userId]);
      await client.query(
        `INSERT INTO user_interests (user_id, interest_id, weight, source)
         SELECT $1, UNNEST($2::int[]), 1.0, 'onboarding'
         ON CONFLICT (user_id, interest_id) DO UPDATE SET source = 'onboarding', weight = 1.0`,
        [userId, unique]
      );
      await client.query(
        `INSERT INTO user_settings (user_id, interests_completed_at) VALUES ($1, NOW())
         ON CONFLICT (user_id) DO UPDATE SET interests_completed_at = NOW(), interests_skipped_at = NULL, updated_at = NOW()`,
        [userId]
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    return this.forUser(userId);
  }

  /** The user chose "Skip for now". Records the time so the nudge can be rate limited. */
  async skip(userId: string): Promise<void> {
    await query(
      `INSERT INTO user_settings (user_id, interests_skipped_at) VALUES ($1, NOW())
       ON CONFLICT (user_id) DO UPDATE SET interests_skipped_at = NOW(), updated_at = NOW()`,
      [userId]
    );
  }
}

export const interestsService = new InterestsService();
