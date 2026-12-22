import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { AppConfig } from '../config';
import { createAuthenticateMiddleware, requireRole } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { UserService } from '../services/userService';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }
});

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(),
  role: z.enum(['ADMIN', 'STUDENT']).optional(),
  active: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional()
});

const createUserSchema = z.object({
  name: z.string().trim().min(1).max(150),
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(128),
  role: z.enum(['ADMIN', 'STUDENT']).default('STUDENT')
});

const updateUserSchema = z
  .object({
    name: z.string().trim().min(1).max(150).optional(),
    active: z.boolean().optional()
  })
  .refine((data) => data.name !== undefined || data.active !== undefined, {
    message: 'At least one field (name or active) must be provided'
  });

const resetPasswordSchema = z.object({
  newPassword: z.string().min(8).max(128).optional()
});

export function createUserRouter(userService: UserService, config: AppConfig): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(config);

  router.use(authenticate, requireRole('ADMIN'));

  router.get('/', async (req, res, next) => {
    try {
      const query = listQuerySchema.parse(req.query);
      const result = await userService.listUsers(query);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const body = createUserSchema.parse(req.body);
      const user = await userService.createUser(body);
      res.status(201).json({ data: user });
    } catch (err) {
      next(err);
    }
  });

  router.post('/import', upload.single('file'), async (req, res, next) => {
    try {
      if (!req.file) {
        throw new AppError(400, 'FILE_REQUIRED', 'CSV file is required under form field "file"');
      }
      const result = await userService.importStudentsCsv(req.file.buffer);
      res.status(200).json({ data: result });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const body = updateUserSchema.parse(req.body);
      const updated = await userService.updateUser(req.params.id, req.user!.sub, body);
      res.status(200).json({ data: updated });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/reset-password', async (req, res, next) => {
    try {
      const body = resetPasswordSchema.parse(req.body || {});
      const result = await userService.resetPassword(req.params.id, body.newPassword);
      res.status(200).json({ data: result });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
