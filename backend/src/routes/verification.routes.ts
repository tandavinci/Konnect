import { Router, Request, Response, NextFunction } from 'express';
import { authenticate, validate } from '../middleware';
import { consumeDaily } from '../middleware/redisRateLimit';
import { AppError } from '../middleware/errorHandler';
import { verificationService } from '../services/verification.service';
import { getIdentityProvider } from '../verification';
import { startVerificationSchema, stubCompleteSchema } from '../validators/verification.validators';
import { success } from '../utils/response';

const router = Router();

/**
 * POST /api/v1/verification/webhook/:provider
 * Vendor callback. The raw body is needed for the signature, so app.ts mounts
 * express.raw on this path before express.json. No login: the signature is the credential.
 */
router.post('/webhook/:provider', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const provider = getIdentityProvider();
    if (provider.name !== req.params.provider) throw new AppError(404, 'Route not found', 'NOT_FOUND');
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const result = provider.verifyWebhook(raw, req.headers);
    const applied = await verificationService.applyResult(provider.name, result);
    return success(res, { received: true, updated: applied.updated });
  } catch (err) {
    next(err);
  }
});

/** GET /api/v1/verification/status  Live status of the caller. */
router.get('/status', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await verificationService.getStatus(req.user!.userId));
  } catch (err) {
    next(err);
  }
});

/** POST /api/v1/verification/start  Body { consent: true }. Returns the hosted flow url (empty in test mode). */
router.post('/start', authenticate, validate(startVerificationSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    await consumeDaily('verification_start', req.user!.userId, 10, 'You have started too many checks today. Try again tomorrow.');
    return success(res, await verificationService.start(req.user!.userId), 201);
  } catch (err) {
    next(err);
  }
});

/** POST /api/v1/verification/stub/complete  Test mode only. Finishes the pending session without an ID check. */
router.post('/stub/complete', authenticate, validate(stubCompleteSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await verificationService.stubComplete(req.user!.userId, req.body.outcome));
  } catch (err) {
    next(err);
  }
});

/** DELETE /api/v1/verification  Withdraw and delete every verification record of the caller. */
router.delete('/', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    return success(res, await verificationService.withdraw(req.user!.userId));
  } catch (err) {
    next(err);
  }
});

export default router;
