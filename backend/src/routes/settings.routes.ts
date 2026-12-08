import { Router, Request, Response, NextFunction } from 'express';
import { authenticate, validate } from '../middleware';
import { settingsService } from '../services/settings.service';
import { updateSettingsSchema } from '../validators/settings.validators';
import { success } from '../utils/response';

const router = Router();

/**
 * GET /api/v1/settings
 * The current user's settings, read from the database on every call.
 */
router.get('/', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await settingsService.get(req.user!.userId));
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/v1/settings
 * Change one or more of intent, theme, tracking_consent.
 */
router.put('/', authenticate, validate(updateSettingsSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await settingsService.update(req.user!.userId, req.body));
  } catch (err) {
    next(err);
  }
});

export default router;
