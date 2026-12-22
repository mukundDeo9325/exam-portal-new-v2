import { Router } from 'express';
import { AppConfig } from '../config';
import { createInternalKeyMiddleware } from '../middleware/auth';
import { UserService } from '../services/userService';

export function createInternalRouter(userService: UserService, config: AppConfig): Router {
  const router = Router();
  router.use(createInternalKeyMiddleware(config));

  router.get('/users', async (req, res, next) => {
    try {
      const raw = typeof req.query.ids === 'string' ? req.query.ids : '';
      const ids = raw
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean);
      const users = await userService.getInternalUsers(ids);
      res.status(200).json({ data: users });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
