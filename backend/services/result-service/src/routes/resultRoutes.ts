import { Router } from 'express';
import { z } from 'zod';
import { AppConfig } from '../config';
import { createAuthenticateMiddleware, requireRole } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { ExportService } from '../services/exportService';
import { ResultService } from '../services/resultService';

const adminListQuerySchema = z.object({
  examId: z.string().min(1),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional()
});

const examIdBodySchema = z.object({
  examId: z.string().min(1)
});

export function createResultRouter(
  resultService: ResultService,
  exportService: ExportService,
  config: AppConfig
): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(config);

  router.use(authenticate);

  router.get('/mine', requireRole('STUDENT'), async (req, res, next) => {
    try {
      const data = await resultService.listStudentResults(req.user!.sub);
      res.status(200).json({ data, meta: { page: 1, pageSize: data.length || 20, total: data.length } });
    } catch (err) {
      next(err);
    }
  });

  router.get('/mine/:attemptId', requireRole('STUDENT'), async (req, res, next) => {
    try {
      const detail = await resultService.getStudentResultDetail(req.user!.sub, req.params.attemptId);
      res.status(200).json({ data: detail });
    } catch (err) {
      next(err);
    }
  });

  router.get('/summary', requireRole('ADMIN'), async (req, res, next) => {
    try {
      const examId = typeof req.query.examId === 'string' ? req.query.examId.trim() : '';
      if (!examId) throw new AppError(400, 'EXAM_ID_REQUIRED', 'Query parameter examId is required');
      const summary = await resultService.getExamSummary(examId);
      res.status(200).json({ data: summary });
    } catch (err) {
      next(err);
    }
  });

  router.get('/export', requireRole('ADMIN'), async (req, res, next) => {
    try {
      const examId = typeof req.query.examId === 'string' ? req.query.examId.trim() : '';
      const format = req.query.format;
      if (!examId) throw new AppError(400, 'EXAM_ID_REQUIRED', 'Query parameter examId is required');
      if (format !== 'csv' && format !== 'xlsx' && format !== 'pdf') {
        throw new AppError(400, 'INVALID_FORMAT', 'Query parameter format must be csv, xlsx, or pdf');
      }
      const exported = await exportService.exportExam(examId, format);
      res.setHeader('Content-Type', exported.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
      res.status(200).send(exported.buffer);
    } catch (err) {
      next(err);
    }
  });

  router.get('/export-all', requireRole('ADMIN'), async (_req, res, next) => {
    try {
      const exported = await exportService.exportAllZip();
      res.setHeader('Content-Type', exported.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
      res.status(200).send(exported.buffer);
    } catch (err) {
      next(err);
    }
  });

  router.get('/', requireRole('ADMIN'), async (req, res, next) => {
    try {
      const query = adminListQuerySchema.parse(req.query);
      const result = await resultService.listAdminResults(query);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/publish', requireRole('ADMIN'), async (req, res, next) => {
    try {
      const body = examIdBodySchema.parse(req.body);
      const result = await resultService.publishResults(body.examId);
      res.status(200).json({ data: result });
    } catch (err) {
      next(err);
    }
  });

  router.post('/regrade', requireRole('ADMIN'), async (req, res, next) => {
    try {
      const body = examIdBodySchema.parse(req.body);
      const result = await resultService.regradeExam(body.examId, req.user!.sub);
      res.status(200).json({ data: result });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
