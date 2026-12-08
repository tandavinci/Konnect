import { Request, Response, NextFunction } from 'express';
import { AppError } from './errorHandler';
import { verificationService } from '../services/verification.service';

/**
 * Needs a verified identity. Reads the live database row on every call;
 * nothing in the JWT is trusted for this. Run after `authenticate`.
 */
export async function requireVerified(req: Request, _res: Response, next: NextFunction) {
  try {
    if (!req.user) return next(new AppError(401, 'Log in to continue.', 'UNAUTHORIZED'));
    if (!(await verificationService.isVerified(req.user.userId))) {
      return next(new AppError(403, 'Verify your identity to do this. It takes about two minutes.', 'IDENTITY_VERIFICATION_REQUIRED'));
    }
    next();
  } catch (err) {
    next(err);
  }
}
