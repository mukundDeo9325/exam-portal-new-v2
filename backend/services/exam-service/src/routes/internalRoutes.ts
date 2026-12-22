import { Router } from 'express';
import { AppConfig } from '../config';
import { createInternalKeyMiddleware } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { ExamService } from '../services/examService';
import { QuestionService } from '../services/questionService';

export function createInternalRouter(
  examService: ExamService,
  questionService: QuestionService,
  config: AppConfig
): Router {
  const router = Router();
  router.use(createInternalKeyMiddleware(config));

  router.get('/exams/:id/paper', async (req, res, next) => {
    try {
      const studentId = typeof req.query.studentId === 'string' ? req.query.studentId.trim() : '';
      if (!studentId) {
        throw new AppError(400, 'STUDENT_ID_REQUIRED', 'Query parameter studentId is required');
      }
      const paper = await examService.getInternalPaper(req.params.id, studentId);
      res.status(200).json({ data: paper });
    } catch (err) {
      next(err);
    }
  });

  router.get('/exams/:id', async (req, res, next) => {
    try {
      const exam = await examService.getInternalExam(req.params.id);
      res.status(200).json({ data: exam });
    } catch (err) {
      next(err);
    }
  });

  router.get('/questions', async (req, res, next) => {
    try {
      const raw = typeof req.query.ids === 'string' ? req.query.ids : '';
      const ids = raw
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean);
      const questions = await questionService.getInternalQuestions(ids);
      res.status(200).json({ data: questions });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
