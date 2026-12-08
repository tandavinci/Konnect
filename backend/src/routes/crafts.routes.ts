import { Router, Request, Response, NextFunction } from 'express';
import { query } from '../config/database';
import { safeRedisGet, safeRedisSet } from '../config/redis';
import { success } from '../utils/response';

const router = Router();

/**
 * GET /api/v1/crafts
 * Get all film crafts grouped by department.
 * Cached for 1 hour since this data rarely changes.
 */
router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const cacheKey = 'crafts:all';
    const cached = await safeRedisGet(cacheKey);

    if (cached) {
      return success(res, JSON.parse(cached));
    }

    const result = await query(
      `SELECT id, department, craft_name FROM crafts_taxonomy ORDER BY department, craft_name`
    );

    // Group by department for easier frontend consumption
    const grouped: Record<string, { id: number; craft_name: string }[]> = {};
    for (const row of result.rows) {
      if (!grouped[row.department]) {
        grouped[row.department] = [];
      }
      grouped[row.department].push({ id: row.id, craft_name: row.craft_name });
    }

    const response = {
      crafts: result.rows,
      departments: grouped,
    };

    await safeRedisSet(cacheKey, JSON.stringify(response), 'EX', 3600);
    return success(res, response);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/crafts/:id
 * Get a single craft by ID.
 */
router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const result = await query(
      `SELECT id, department, craft_name FROM crafts_taxonomy WHERE id = $1`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'We couldn\'t find that craft.' } });
    }

    return success(res, result.rows[0]);
  } catch (err) {
    next(err);
  }
});

export default router;
