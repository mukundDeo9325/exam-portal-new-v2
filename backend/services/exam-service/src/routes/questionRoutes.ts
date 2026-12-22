import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { AppConfig } from '../config';
import { createAuthenticateMiddleware, requireRole } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { QuestionImportService } from '../services/questionImportService';
import { QuestionService } from '../services/questionService';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }
});

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(),
  subject: z.string().trim().optional(),
  topic: z.string().trim().optional(),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional()
});

export function createQuestionRouter(
  questionService: QuestionService,
  importService: QuestionImportService,
  config: AppConfig
): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(config);

  router.use(authenticate, requireRole('ADMIN'));

  router.get('/', async (req, res, next) => {
    try {
      const query = listQuerySchema.parse(req.query);
      const result = await questionService.list(query);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const created = await questionService.create(req.body);
      res.status(201).json({ data: created });
    } catch (err) {
      next(err);
    }
  });

  router.post('/import', upload.single('file'), async (req, res, next) => {
    try {
      if (!req.file) {
        throw new AppError(400, 'FILE_REQUIRED', 'File is required under form field "file"');
      }
      const dryRun = String(req.query.dryRun || 'false').toLowerCase() === 'true';
      const result = await importService.importFile(req.file, dryRun);
      res.status(200).json({ data: result });
    } catch (err) {
      next(err);
    }
  });

  router.get('/export', async (req, res, next) => {
    try {
      const format = req.query.format === 'csv' ? 'csv' : req.query.format === 'json' ? 'json' : null;
      if (!format) {
        throw new AppError(400, 'INVALID_FORMAT', 'Query parameter format must be "json" or "csv"');
      }
      const exported = await questionService.exportQuestions(format);
      res.setHeader('Content-Type', exported.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
      res.status(200).send(exported.body);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const question = await questionService.getById(req.params.id);
      res.status(200).json({ data: question });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:id', async (req, res, next) => {
    try {
      const updated = await questionService.update(req.params.id, req.body);
      res.status(200).json({ data: updated });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      await questionService.remove(req.params.id);
      res.status(200).json({ data: { deleted: true } });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
