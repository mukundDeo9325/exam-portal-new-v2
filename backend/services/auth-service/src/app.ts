import cookieParser from 'cookie-parser';
import express, { Express } from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { AppConfig } from './config';
import { logger } from './logger';
import { csrfProtection } from './middleware/csrf';
import { errorHandler } from './middleware/errorHandler';
import { requestIdMiddleware } from './middleware/requestId';
import { IUserRepository } from './repositories/userRepository';
import { createAuthRouter } from './routes/authRoutes';
import { createInternalRouter } from './routes/internalRoutes';
import { createUserRouter } from './routes/userRoutes';
import { AuthService } from './services/authService';
import { LoginThrottle } from './services/loginThrottle';
import { UserService } from './services/userService';

export interface AuthAppDeps {
  config: AppConfig;
  userRepo: IUserRepository;
  checkReadiness: () => Promise<boolean>;
  throttle?: LoginThrottle;
}

export function createApp(deps: AuthAppDeps): { app: Express; authService: AuthService } {
  const app = express();
  const throttle = deps.throttle || new LoginThrottle();
  const authService = new AuthService(deps.userRepo, deps.config, throttle);
  const userService = new UserService(deps.userRepo);

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(requestIdMiddleware);
  app.use(pinoHttp({ logger, customProps: (req) => ({ requestId: req.requestId }) }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(csrfProtection);

  app.get('/health', (_req, res) => {
    res.status(200).json({ data: { status: 'ok', service: 'auth-service' } });
  });

  app.get('/ready', async (_req, res) => {
    try {
      const ok = await deps.checkReadiness();
      if (!ok) {
        res.status(503).json({
          error: { code: 'SERVICE_UNAVAILABLE', message: 'Database is not reachable', details: [] }
        });
        return;
      }
      res.status(200).json({ data: { status: 'ready', service: 'auth-service' } });
    } catch {
      res.status(503).json({
        error: { code: 'SERVICE_UNAVAILABLE', message: 'Database is not reachable', details: [] }
      });
    }
  });

  app.use('/api/auth', createAuthRouter(authService, deps.config));
  app.use('/api/users', createUserRouter(userService, deps.config));
  app.use('/internal', createInternalRouter(userService, deps.config));

  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found', details: [] } });
  });

  app.use(errorHandler);
  return { app, authService };
}
