import cookieParser from 'cookie-parser';
import express, { Express } from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { AppConfig } from './config';
import { logger } from './logger';
import { csrfProtection } from './middleware/csrf';
import { errorHandler } from './middleware/errorHandler';
import { requestIdMiddleware } from './middleware/requestId';
import { IResultRepository } from './repositories/resultRepository';
import { createResultRouter } from './routes/resultRoutes';
import { IAwsNotifier } from './services/awsService';
import { ExportService } from './services/exportService';
import { IResultInternalClient } from './services/internalClient';
import { ResultService } from './services/resultService';

export interface ResultAppDeps {
  config: AppConfig;
  resultRepo: IResultRepository;
  internalClient: IResultInternalClient;
  awsNotifier: IAwsNotifier;
  checkReadiness: () => Promise<boolean>;
}

export function createApp(deps: ResultAppDeps): Express {
  const app = express();
  const resultService = new ResultService(deps.resultRepo, deps.internalClient, deps.awsNotifier);
  const exportService = new ExportService(deps.resultRepo, deps.awsNotifier);

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(requestIdMiddleware);
  app.use(pinoHttp({ logger, customProps: (req) => ({ requestId: req.requestId }) }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(csrfProtection);

  app.get('/health', (_req, res) => {
    res.status(200).json({ data: { status: 'ok', service: 'result-service' } });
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
      res.status(200).json({ data: { status: 'ready', service: 'result-service' } });
    } catch {
      res.status(503).json({
        error: { code: 'SERVICE_UNAVAILABLE', message: 'Database is not reachable', details: [] }
      });
    }
  });

  app.use('/api/results', createResultRouter(resultService, exportService, deps.config));

  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found', details: [] } });
  });

  app.use(errorHandler);
  return app;
}
