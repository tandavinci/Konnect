import { query } from '../config/database';
import { AppError } from '../middleware/errorHandler';

export interface LiveShield {
  accountTier: number;
  totalRaves: number;
}

export class UserService {
  /**
   * Read the mutable values the Shield Check depends on straight from the
   * database. Never take these from the JWT: a token can be up to
   * JWT_EXPIRES_IN old, and a user may have gained Raves or changed tier since.
   */
  async getLiveShield(userId: string): Promise<LiveShield> {
    const result = await query(
      `SELECT account_tier, total_raves FROM users WHERE id = $1`,
      [userId]
    );
    if (result.rows.length === 0) {
      throw new AppError(401, 'Your account no longer exists. Log in again.', 'UNAUTHORIZED');
    }
    return {
      accountTier: Number(result.rows[0].account_tier),
      totalRaves: Number(result.rows[0].total_raves),
    };
  }
}

export const userService = new UserService();
