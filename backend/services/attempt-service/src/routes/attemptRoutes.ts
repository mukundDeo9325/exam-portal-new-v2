import { Router } from 'express';
import { z } from 'zod';
import { AppConfig } from '../config';
import { createAuthenticateMiddleware, requireRole } from '../middleware/auth';
import { AttemptService } from '../services/attemptService';

const startAttemptSchema = z.object({
  examId: z.string().min(1)
});

const saveAnswerSchema = z.object({
  selected: z.array(z.string().min(1).max(2)).max(6),
  markedForReview: z.boolean().default(false),
  seq: z.number().int().min(1)
});

const adminListSchema = z.object({
  examId: z.string().min(1),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional()
});

export function createAttemptRouter(attemptService: AttemptService, config: AppConfig): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(config);

  router.use(authenticate);

  router.post('/', requireRole('STUDENT'), async (req, res, next) => {
    try {
      const body = startAttemptSchema.parse(req.body);
      const attempt = await attemptService.startOrResume(body.examId, req.user!);
      res.status(200).json({ data: attempt });
    } catch (err) {
      next(err);
    }
  });

  router.get('/mine', requireRole('STUDENT'), async (req, res, next) => {
    try {
      const list = await attemptService.listMine(req.user!.sub);
      res.status(200).json({ data: list, meta: { page: 1, pageSize: list.length || 20, total: list.length } });
    } catch (err) {
      next(err);
    }
  });

  router.get('/', requireRole('ADMIN'), async (req, res, next) => {
    try {
      const query = adminListSchema.parse(req.query);
      const result = await attemptService.listAdminMonitor(query);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', requireRole('STUDENT', 'ADMIN'), async (req, res, next) => {
    try {
      const attempt = await attemptService.getAttempt(req.params.id, req.user!);
      res.status(200).json({ data: attempt });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:id/answers/:questionId', requireRole('STUDENT'), async (req, res, next) => {
    try {
      const body = saveAnswerSchema.parse(req.body);
      const result = await attemptService.saveAnswer(
        req.params.id,
        req.params.questionId,
        req.user!,
        body
      );
      res.status(200).json({ data: result });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/submit', requireRole('STUDENT'), async (req, res, next) => {
    try {
      const result = await attemptService.submitAttempt(req.params.id, req.user!);
      res.status(200).json({ data: result });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
