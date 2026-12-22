import { Router } from 'express';
import { z } from 'zod';
import { AppConfig } from '../config';
import { createAuthenticateMiddleware, requireRole } from '../middleware/auth';
import { ExamService } from '../services/examService';

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'CLOSED']).optional()
});

const questionIdsSchema = z.object({
  questionIds: z.array(z.string().min(1))
});

const studentIdsSchema = z.object({
  studentIds: z.array(z.string().min(1))
});

export function createExamRouter(examService: ExamService, config: AppConfig): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(config);

  router.use(authenticate);

  router.get('/mine', requireRole('STUDENT'), async (req, res, next) => {
    try {
      const exams = await examService.listStudentExams(req.user!.sub);
      res.status(200).json({ data: exams, meta: { page: 1, pageSize: exams.length || 20, total: exams.length } });
    } catch (err) {
      next(err);
    }
  });

  router.get('/', requireRole('ADMIN'), async (req, res, next) => {
    try {
      const query = listQuerySchema.parse(req.query);
      const result = await examService.listExams(query);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/', requireRole('ADMIN'), async (req, res, next) => {
    try {
      const created = await examService.createExam(req.body);
      res.status(201).json({ data: created });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', requireRole('ADMIN', 'STUDENT'), async (req, res, next) => {
    try {
      const exam = await examService.getExam(req.params.id, req.user!);
      res.status(200).json({ data: exam });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:id', requireRole('ADMIN'), async (req, res, next) => {
    try {
      const updated = await examService.updateExam(req.params.id, req.body);
      res.status(200).json({ data: updated });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', requireRole('ADMIN'), async (req, res, next) => {
    try {
      await examService.deleteExam(req.params.id);
      res.status(200).json({ data: { deleted: true } });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:id/questions', requireRole('ADMIN'), async (req, res, next) => {
    try {
      const body = questionIdsSchema.parse(req.body);
      const result = await examService.setExamQuestions(req.params.id, body.questionIds);
      res.status(200).json({ data: result });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:id/assignments', requireRole('ADMIN'), async (req, res, next) => {
    try {
      const body = studentIdsSchema.parse(req.body);
      const result = await examService.setExamAssignments(req.params.id, body.studentIds);
      res.status(200).json({ data: result });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/publish', requireRole('ADMIN'), async (req, res, next) => {
    try {
      const exam = await examService.publishExam(req.params.id);
      res.status(200).json({ data: exam });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/close', requireRole('ADMIN'), async (req, res, next) => {
    try {
      const exam = await examService.closeExam(req.params.id);
      res.status(200).json({ data: exam });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
