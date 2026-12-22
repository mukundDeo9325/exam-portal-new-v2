import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { AppConfig } from '../config';
import { AppError } from './errorHandler';

export type UserRole = 'ADMIN' | 'STUDENT';

export interface AuthTokenClaims {
  sub: string;
  name: string;
  email: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthTokenClaims;
    }
  }
}

export function createAuthenticateMiddleware(config: AppConfig) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const token = req.cookies?.token;
    if (!token || typeof token !== 'string') {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
      return;
    }
    try {
      const payload = jwt.verify(token, config.jwtSecret) as AuthTokenClaims;
      if (!payload.sub || !payload.role || !payload.email || !payload.name) {
        next(new AppError(401, 'INVALID_TOKEN', 'Invalid authentication token'));
        return;
      }
      req.user = {
        sub: payload.sub,
        name: payload.name,
        email: payload.email,
        role: payload.role
      };
      next();
    } catch {
      next(new AppError(401, 'INVALID_TOKEN', 'Authentication token is invalid or expired'));
    }
  };
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(new AppError(403, 'FORBIDDEN', 'Insufficient permissions'));
      return;
    }
    next();
  };
}

export function createInternalKeyMiddleware(config: AppConfig) {
  const expected = Buffer.from(config.internalApiKey, 'utf8');
  return (req: Request, _res: Response, next: NextFunction): void => {
    const provided = req.header('X-Internal-Key');
    if (!provided) {
      next(new AppError(401, 'INTERNAL_AUTH_REQUIRED', 'Missing X-Internal-Key header'));
      return;
    }
    const providedBuf = Buffer.from(provided, 'utf8');
    if (
      providedBuf.length !== expected.length ||
      !crypto.timingSafeEqual(providedBuf, expected)
    ) {
      next(new AppError(403, 'INTERNAL_AUTH_INVALID', 'Invalid X-Internal-Key header'));
      return;
    }
    next();
  };
}
