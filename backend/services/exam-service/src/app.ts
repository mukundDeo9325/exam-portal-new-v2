import cookieParser from 'cookie-parser';
import express, { Express } from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { AppConfig } from './config';
import { logger } from './logger';
import { csrfProtection } from './middleware/csrf';
import { errorHandler } from './middleware/errorHandler';
import { requestIdMiddleware } from './middleware/requestId';
import { IExamRepository } from './repositories/examRepository';
import { IQuestionRepository } from './repositories/questionRepository';
import { createExamRouter } from './routes/examRoutes';
import { createInternalRouter } from './routes/internalRoutes';
import { createQuestionRouter } from './routes/questionRoutes';
import { ExamService } from './services/examService';
import { IAttemptChecker } from './services/internalClient';
import { QuestionImportService } from './services/questionImportService';
import { QuestionService } from './services/questionService';
import { IS3Uploader } from './services/s3Service';

export interface ExamAppDeps {
  config: AppConfig;
  questionRepo: IQuestionRepository;
  examRepo: IExamRepository;
  attemptChecker: IAttemptChecker;
  s3Uploader: IS3Uploader;
  checkReadiness: () => Promise<boolean>;
}

export function createApp(deps: ExamAppDeps): Express {
  const app = express();
  const questionService = new QuestionService(deps.questionRepo);
  const importService = new QuestionImportService(deps.questionRepo, deps.s3Uploader);
  const examService = new ExamService(deps.examRepo, deps.questionRepo, deps.attemptChecker);

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(requestIdMiddleware);
  app.use(pinoHttp({ logger, customProps: (req) => ({ requestId: req.requestId }) }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(csrfProtection);

  app.get('/health', (_req, res) => {
    res.status(200).json({ data: { status: 'ok', service: 'exam-service' } });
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
      res.status(200).json({ data: { status: 'ready', service: 'exam-service' } });
    } catch {
      res.status(503).json({
        error: { code: 'SERVICE_UNAVAILABLE', message: 'Database is not reachable', details: [] }
      });
    }
  });

  app.use('/api/questions', createQuestionRouter(questionService, importService, deps.config));
  app.use('/api/exams', createExamRouter(examService, deps.config));
  app.use('/internal', createInternalRouter(examService, questionService, deps.config));

  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found', details: [] } });
  });

  app.use(errorHandler);
  return app;
}
