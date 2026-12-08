import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { AppError } from './errorHandler';

export interface AuthPayload {
  userId: string;
  email: string;
  accountTier: number;
  totalRaves: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthPayload;
    }
  }
}

export function authenticate(req: Request, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AppError(401, 'Log in to continue.', 'UNAUTHORIZED'));
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, config.jwt.secret) as AuthPayload;
    req.user = decoded;
    next();
  } catch (err) {
    return next(new AppError(401, 'Your session has expired. Log in again.', 'INVALID_TOKEN'));
  }
}

export function requireTier(minTier: number) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError(401, 'Log in to continue.', 'UNAUTHORIZED'));
    }
    if (req.user.accountTier < minTier) {
      return next(new AppError(403, 'This needs a Pro or Studio account.', 'FORBIDDEN'));
    }
    next();
  };
}
