import { Router, Request, Response, NextFunction } from 'express';
import { authenticate, validate } from '../middleware';
import { authRateLimiter, refreshRateLimiter } from '../middleware/rateLimiter';
import { authService } from '../services/auth.service';
import {
  registerSchema,
  loginSchema,
  refreshTokenSchema,
  changePasswordSchema,
} from '../validators/auth.validators';
import { success, created } from '../utils/response';

const router = Router();

/**
 * POST /api/v1/auth/register
 * Create a new user account.
 */
router.post(
  '/register',
  authRateLimiter,
  validate(registerSchema, 'body'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await authService.register(req.body);
      return created(res, result);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/auth/login
 * Authenticate with email/password and receive tokens.
 */
router.post(
  '/login',
  authRateLimiter,
  validate(loginSchema, 'body'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { email, password } = req.body;
      const result = await authService.login(email, password);
      return success(res, result);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/auth/refresh
 * Exchange a refresh token for a new access token.
 * Implements token rotation - old refresh token is invalidated.
 */
router.post(
  '/refresh',
  refreshRateLimiter,
  validate(refreshTokenSchema, 'body'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { refresh_token } = req.body;
      const result = await authService.refreshToken(refresh_token);
      return success(res, result);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/auth/change-password
 * Change the authenticated user's password.
 */
router.post(
  '/change-password',
  authenticate,
  validate(changePasswordSchema, 'body'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { current_password, new_password } = req.body;
      const result = await authService.changePassword(req.user!.userId, current_password, new_password);
      return success(res, result);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/auth/logout
 * Invalidate all refresh tokens for the user.
 */
router.post(
  '/logout',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await authService.logout(req.user!.userId);
      return success(res, result);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/v1/auth/me
 * Get the current authenticated user's full profile.
 */
router.get(
  '/me',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = await authService.getMe(req.user!.userId);
      return success(res, user);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
