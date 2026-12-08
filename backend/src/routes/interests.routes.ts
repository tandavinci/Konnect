import { Router, Request, Response, NextFunction } from 'express';
import { authenticate, validate } from '../middleware';
import { interestsService } from '../services/interests.service';
import { settingsService } from '../services/settings.service';
import { setInterestsSchema } from '../validators/interests.validators';
import { success } from '../utils/response';

const router = Router();

/** GET /api/v1/interests  Public list, grouped client-side by `kind`. Cached for an hour. */
router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await interestsService.list());
  } catch (err) {
    next(err);
  }
});

/** GET /api/v1/interests/me  The caller's picks. */
router.get('/me', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await interestsService.forUser(req.user!.userId));
  } catch (err) {
    next(err);
  }
});

/** PUT /api/v1/interests/me  Replace the caller's picks (3 to 10). */
router.put('/me', authenticate, validate(setInterestsSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const picks = await interestsService.replaceForUser(req.user!.userId, req.body.interest_ids);
    return success(res, { interests: picks, settings: await settingsService.get(req.user!.userId) });
  } catch (err) {
    next(err);
  }
});

/** POST /api/v1/interests/skip  "Skip for now" in the picker. */
router.post('/skip', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    await interestsService.skip(req.user!.userId);
    return success(res, await settingsService.get(req.user!.userId));
  } catch (err) {
    next(err);
  }
});

export default router;
