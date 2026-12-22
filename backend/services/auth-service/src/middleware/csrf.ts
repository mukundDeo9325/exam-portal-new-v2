import { NextFunction, Request, Response } from 'express';
import { AppError } from './errorHandler';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function csrfProtection(req: Request, _res: Response, next: NextFunction): void {
  if (!STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }
  if (!req.path.startsWith('/api/')) {
    next();
    return;
  }
  const header = req.header('X-Requested-With');
  if (header !== 'exam-portal') {
    next(new AppError(403, 'CSRF_HEADER_REQUIRED', 'Missing or invalid X-Requested-With header'));
    return;
  }
  next();
}
