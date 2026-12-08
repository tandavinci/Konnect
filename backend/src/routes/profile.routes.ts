import { Router } from 'express';
import { authenticate } from '../middleware';
import { query } from '../config/database';
import { success } from '../utils/response';
import { AppError } from '../middleware/errorHandler';

const router = Router();

// GET /api/v1/profiles/:userId
router.get('/:userId', async (req, res, next) => {
  try {
    const { userId } = req.params;
    const result = await query(
      `SELECT u.id, u.full_name, u.account_tier, u.total_raves, u.created_at,
              up.bio, up.portfolio_urls, up.headshot_url,
              pc.craft_name AS primary_craft, pc.department AS primary_department,
              sc.craft_name AS secondary_craft, sc.department AS secondary_department,
              ul.home_city, ul.home_state
       FROM users u
       LEFT JOIN user_profiles up ON up.user_id = u.id
       LEFT JOIN crafts_taxonomy pc ON pc.id = up.primary_craft_id
       LEFT JOIN crafts_taxonomy sc ON sc.id = up.secondary_craft_id
       LEFT JOIN user_locations ul ON ul.user_id = u.id
       WHERE u.id = $1`,
      [userId]
    );

    if (result.rows.length === 0) {
      return next(new AppError(404, 'We couldn\'t find that profile.', 'NOT_FOUND'));
    }

    return success(res, result.rows[0]);
  } catch (err) {
    next(err);
  }
});

// PUT /api/v1/profiles
router.put('/', authenticate, async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const { bio, portfolio_urls, headshot_url, primary_craft_id, secondary_craft_id } = req.body;

    await query(
      `INSERT INTO user_profiles (user_id, bio, portfolio_urls, headshot_url, primary_craft_id, secondary_craft_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (user_id) DO UPDATE SET
         bio = COALESCE($2, user_profiles.bio),
         portfolio_urls = COALESCE($3, user_profiles.portfolio_urls),
         headshot_url = COALESCE($4, user_profiles.headshot_url),
         primary_craft_id = COALESCE($5, user_profiles.primary_craft_id),
         secondary_craft_id = COALESCE($6, user_profiles.secondary_craft_id)`,
      [userId, bio, JSON.stringify(portfolio_urls), headshot_url, primary_craft_id, secondary_craft_id]
    );

    return success(res, { message: 'Profile saved' });
  } catch (err) {
    next(err);
  }
});

export default router;
