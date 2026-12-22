import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { AppConfig } from '../config';
import { createAuthenticateMiddleware, requireRole } from '../middleware/auth';
import { PracticalService } from './practicalService';

const configSchema = z.object({
  enabled: z.boolean(),
  questions: z.array(z.string().trim().min(1, 'Question cannot be empty').max(5000)).length(5)
});

const uploadSchema = z.object({
  fileName: z.string().min(1).max(255),
  fileSize: z.number().int().min(1)
});

const confirmSchema = z.object({ key: z.string().min(1).max(700) });

export function createPracticalRouter(service: PracticalService, config: AppConfig): Router {
  const router = Router();
  router.use(createAuthenticateMiddleware(config));

  const handle = (fn: (req: Request) => Promise<unknown>) => async (req: Request, res: Response, next: (e: unknown) => void) => {
    try {
      res.status(200).json({ data: await fn(req) });
    } catch (err) {
      next(err);
    }
  };

  const admin = requireRole('ADMIN');
  const student = requireRole('STUDENT');

  router.get('/exams/:examId', admin, handle((req) => service.getConfig(req.params.examId)));
  router.put('/exams/:examId', admin, handle((req) => service.saveConfig(req.params.examId, configSchema.parse(req.body))));
  router.get('/exams/:examId/submissions', admin, handle((req) => service.listSubmissions(req.params.examId)));
  router.get('/videos/:attemptId', admin, handle((req) => service.getVideoUrl(req.params.attemptId, req.query.download === '1')));

  router.get('/attempts/:attemptId', student, handle((req) => service.getForStudent(req.params.attemptId, req.user!)));
  router.post('/attempts/:attemptId/upload-url', student, handle((req) =>
    service.requestUpload(req.params.attemptId, req.user!, uploadSchema.parse(req.body))
  ));
  router.post('/attempts/:attemptId/confirm', student, handle((req) =>
    service.confirmUpload(req.params.attemptId, req.user!, confirmSchema.parse(req.body).key)
  ));

  return router;
}
