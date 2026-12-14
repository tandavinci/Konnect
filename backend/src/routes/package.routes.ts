import { Router, Request, Response, NextFunction } from 'express';
import { authenticate, validate } from '../middleware';
import { packageService } from '../services/package.service';
import {
  createPackageSchema,
  updatePackageSchema,
  packageIdParam,
  userIdParam,
  inviteSchema,
} from '../validators/package.validators';
import { success } from '../utils/response';

const router = Router();

/** GET /api/v1/packages/user/:userId  A person's published packages (max 3). */
router.get('/user/:userId', authenticate, validate(userIdParam, 'params'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await packageService.listForUser(req.params.userId));
  } catch (err) {
    next(err);
  }
});

/** GET /api/v1/packages/mine */
router.get('/mine', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await packageService.listForUser(req.user!.userId));
  } catch (err) {
    next(err);
  }
});

router.post('/', authenticate, validate(createPackageSchema, 'body'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await packageService.create(req.user!.userId, req.body), 201);
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', authenticate, validate(packageIdParam, 'params'), validate(updatePackageSchema, 'body'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await packageService.update(req.user!.userId, req.params.id, req.body));
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', authenticate, validate(packageIdParam, 'params'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await packageService.remove(req.user!.userId, req.params.id));
  } catch (err) {
    next(err);
  }
});

/** POST /api/v1/packages/:id/invite  Send a package invite to the owner. */
router.post('/:id/invite', authenticate, validate(packageIdParam, 'params'), validate(inviteSchema, 'body'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await packageService.invite(req.user!.userId, req.params.id, req.body), 201);
  } catch (err) {
    next(err);
  }
});

export default router;
