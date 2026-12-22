import { Router } from 'express';
import { AppConfig } from '../config';
import { createInternalKeyMiddleware } from '../middleware/auth';
import { AttemptService } from '../services/attemptService';

export function createInternalRouter(attemptService: AttemptService, config: AppConfig): Router {
  const router = Router();
  router.use(createInternalKeyMiddleware(config));

  router.get('/attempts/submitted', async (req, res, next) => {
    try {
      const since = typeof req.query.since === 'string' ? req.query.since : undefined;
      const items = await attemptService.listSubmittedInternal(since);
      res.status(200).json({ data: items });
    } catch (err) {
      next(err);
    }
  });

  router.get('/attempts/exam/:examId/has-started', async (req, res, next) => {
    try {
      const result = await attemptService.hasExamStarted(req.params.examId);
      res.status(200).json({ data: result });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
