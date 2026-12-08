import { Router } from 'express';
import { authenticate, validate } from '../middleware';
import { updateMyProfileSchema, setProfileLinksSchema } from '../validators/profile.validators';
import { classifyLink } from '../utils/links';
import { locationService } from '../services/location.service';
import { authService } from '../services/auth.service';
import { pool, query } from '../config/database';
import { success } from '../utils/response';
import { AppError } from '../middleware/errorHandler';
import { profileMediaService } from '../services/profile-media.service';

const router = Router();

const LINK_COLUMNS = 'id, label, url, platform, position';

// GET /api/v1/profiles/me/links  The caller's links, in order.
router.get('/me/links', authenticate, async (req, res, next) => {
  try {
    const rows = await query(`SELECT ${LINK_COLUMNS} FROM profile_links WHERE user_id = $1 ORDER BY position`, [req.user!.userId]);
    return success(res, rows.rows);
  } catch (err) {
    next(err);
  }
});

// PUT /api/v1/profiles/me/links  Replace the caller's links (max 8). Position follows array order.
router.put('/me/links', authenticate, validate(setProfileLinksSchema), async (req, res, next) => {
  const client = await pool.connect();
  try {
    const links = (req.body.links as { label: string; url: string }[]).map((l, position) => {
      const c = classifyLink(l.url)!;
      return { label: l.label, url: c.url, platform: c.platform, position };
    });
    await client.query('BEGIN');
    await client.query(`DELETE FROM profile_links WHERE user_id = $1`, [req.user!.userId]);
    for (const l of links) {
      await client.query(
        `INSERT INTO profile_links (user_id, label, url, platform, position) VALUES ($1, $2, $3, $4, $5)`,
        [req.user!.userId, l.label, l.url, l.platform, l.position]
      );
    }
    await client.query('COMMIT');
    const rows = await query(`SELECT ${LINK_COLUMNS} FROM profile_links WHERE user_id = $1 ORDER BY position`, [req.user!.userId]);
    return success(res, rows.rows);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    client.release();
  }
});

// GET /api/v1/profiles/:userId
router.get('/:userId', async (req, res, next) => {
  try {
    const { userId } = req.params;
    const result = await query(
      `SELECT u.id, u.full_name, u.account_tier, u.total_raves, u.created_at,
              up.bio, up.portfolio_urls, up.headshot_url,
              pc.craft_name AS primary_craft, pc.department AS primary_department,
              sc.craft_name AS secondary_craft, sc.department AS secondary_department,
              ul.home_city, ul.home_state,
              EXISTS (SELECT 1 FROM identity_verifications iv WHERE iv.user_id = u.id AND iv.status = 'verified') AS verified,
              (SELECT COUNT(*)::int FROM follows f WHERE f.followee_id = u.id) AS follower_count,
              (SELECT COUNT(*)::int FROM follows f WHERE f.follower_id = u.id) AS following_count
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

    const links = await query(`SELECT ${LINK_COLUMNS} FROM profile_links WHERE user_id = $1 ORDER BY position`, [userId]);
    const media = await profileMediaService.list(userId);
    return success(res, { ...result.rows[0], links: links.rows, media });
  } catch (err) {
    next(err);
  }
});

// PUT /api/v1/profiles/me
// Partial update of the caller's profile and home city. Only keys that are sent change;
// secondary_craft_id and bio accept null to clear them.
router.put('/me', authenticate, validate(updateMyProfileSchema), async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const body = req.body as Record<string, any>;

    const craftIds = [body.primary_craft_id, body.secondary_craft_id].filter((v) => typeof v === 'number');
    if (craftIds.length > 0) {
      const found = await query(`SELECT id FROM crafts_taxonomy WHERE id = ANY($1::int[])`, [craftIds]);
      if (found.rows.length !== new Set(craftIds).size) {
        return next(new AppError(400, 'Pick a craft from the list.', 'INVALID_CRAFT'));
      }
    }

    const columns: Array<[string, any]> = [];
    if (body.primary_craft_id !== undefined) columns.push(['primary_craft_id', body.primary_craft_id]);
    if (body.secondary_craft_id !== undefined) columns.push(['secondary_craft_id', body.secondary_craft_id]);
    if (body.bio !== undefined) columns.push(['bio', body.bio]);
    if (body.portfolio_urls !== undefined) columns.push(['portfolio_urls', JSON.stringify(body.portfolio_urls)]);

    if (columns.length > 0) {
      // Column names come from the fixed list above, never from user input
      const names = columns.map(([c]) => c);
      const placeholders = columns.map((_, i) => `$${i + 2}`);
      const updates = names.map((c, i) => `${c} = ${placeholders[i]}`);
      await query(
        `INSERT INTO user_profiles (user_id, ${names.join(', ')})
         VALUES ($1, ${placeholders.join(', ')})
         ON CONFLICT (user_id) DO UPDATE SET ${updates.join(', ')}, updated_at = NOW()`,
        [userId, ...columns.map(([, v]) => v)]
      );
    }

    if (body.home_city !== undefined && body.home_state !== undefined) {
      await locationService.setHomeLocation(userId, { home_city: body.home_city, home_state: body.home_state });
    }

    return success(res, await authService.getMe(userId));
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
