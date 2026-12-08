import { Router, Request, Response, NextFunction } from 'express';
import { authenticate, validate } from '../middleware';
import { settingsService } from '../services/settings.service';
import { eventsService } from '../services/events.service';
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

/** POST /api/v1/settings/activity/reset  Clear learned affinity and the seen set. Picked interests stay. */
router.post('/activity/reset', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    await eventsService.resetRecommendations(req.user!.userId);
    return success(res, { reset: true });
  } catch (err) {
    next(err);
  }
});

/** DELETE /api/v1/settings/activity  Delete this member's recorded actions, affinity and seen set. */
router.delete('/activity', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await eventsService.deleteActivityData(req.user!.userId));
  } catch (err) {
    next(err);
  }
});

export default router;
