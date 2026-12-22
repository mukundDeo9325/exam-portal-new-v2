import { Router } from 'express';
import { z } from 'zod';
import { AppConfig } from '../config';
import { createAuthenticateMiddleware } from '../middleware/auth';
import { AuthService, TOKEN_TTL_SECONDS } from '../services/authService';

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1)
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128)
});

export function createAuthRouter(authService: AuthService, config: AppConfig): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(config);

  router.post('/login', async (req, res, next) => {
    try {
      const body = loginSchema.parse(req.body);
      const result = await authService.login(body.email, body.password);
      res.cookie('token', result.token, {
        httpOnly: true,
        sameSite: 'strict',
        secure: config.cookieSecure,
        maxAge: TOKEN_TTL_SECONDS * 1000,
        path: '/'
      });
      res.status(200).json({ data: { user: result.user } });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', (_req, res) => {
    res.clearCookie('token', {
      httpOnly: true,
      sameSite: 'strict',
      secure: config.cookieSecure,
      path: '/'
    });
    res.status(200).json({ data: { loggedOut: true } });
  });

  router.get('/me', authenticate, async (req, res, next) => {
    try {
      const user = await authService.getCurrentUser(req.user!.sub);
      res.status(200).json({ data: { user } });
    } catch (err) {
      next(err);
    }
  });

  router.post('/change-password', authenticate, async (req, res, next) => {
    try {
      const body = changePasswordSchema.parse(req.body);
      await authService.changePassword(req.user!.sub, body.currentPassword, body.newPassword);
      res.status(200).json({ data: { changed: true } });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
