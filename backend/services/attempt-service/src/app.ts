import cookieParser from 'cookie-parser';
import express, { Express } from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { AppConfig } from './config';
import { logger } from './logger';
import { csrfProtection } from './middleware/csrf';
import { errorHandler } from './middleware/errorHandler';
import { requestIdMiddleware } from './middleware/requestId';
import { IPracticalRepository } from './practical/practicalRepository';
import { createPracticalRouter } from './practical/practicalRoutes';
import { PracticalService } from './practical/practicalService';
import { IVideoStorage } from './practical/videoStorage';
import { IAttemptRepository } from './repositories/attemptRepository';
import { createAttemptRouter } from './routes/attemptRoutes';
import { createInternalRouter } from './routes/internalRoutes';
import { AttemptService } from './services/attemptService';
import { IInternalClient } from './services/internalClient';

export interface AttemptAppDeps {
  config: AppConfig;
  attemptRepo: IAttemptRepository;
  internalClient: IInternalClient;
  checkReadiness: () => Promise<boolean>;
  nowFn?: () => Date;
  practical?: { repo: IPracticalRepository; storage: IVideoStorage | null };
}

export function createApp(deps: AttemptAppDeps): Express {
  const app = express();
  const attemptService = new AttemptService(deps.attemptRepo, deps.internalClient, deps.nowFn);

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(requestIdMiddleware);
  app.use(pinoHttp({ logger, customProps: (req) => ({ requestId: req.requestId }) }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(csrfProtection);

  app.get('/health', (_req, res) => {
    res.status(200).json({ data: { status: 'ok', service: 'attempt-service' } });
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
      res.status(200).json({ data: { status: 'ready', service: 'attempt-service' } });
    } catch {
      res.status(503).json({
        error: { code: 'SERVICE_UNAVAILABLE', message: 'Database is not reachable', details: [] }
      });
    }
  });

  // Must be mounted before the attempt router, whose '/:id' route would otherwise capture it.
  if (deps.practical) {
    const practicalService = new PracticalService(
      deps.practical.repo,
      deps.attemptRepo,
      deps.practical.storage,
      deps.nowFn
    );
    app.use('/api/attempts/practical', createPracticalRouter(practicalService, deps.config));
  }
  app.use('/api/attempts', createAttemptRouter(attemptService, deps.config));
  app.use('/internal', createInternalRouter(attemptService, deps.config));

  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found', details: [] } });
  });

  app.use(errorHandler);
  return app;
}
