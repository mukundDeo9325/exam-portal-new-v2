import crypto from 'crypto';
import { z } from 'zod';
import { AppError } from '../middleware/errorHandler';
import { ExamRecord, ExamStatus, IExamRepository } from '../repositories/examRepository';
import { IQuestionRepository } from '../repositories/questionRepository';
import { IAttemptChecker } from './internalClient';

export const examPayloadSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    instructions: z.string().trim().max(10000).default(''),
    durationMinutes: z.number().int().min(1).max(600),
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
    marksPerQuestion: z.number().positive().max(100),
    negativeMarks: z.number().min(0).max(100),
    passPercentage: z.number().min(0).max(100),
    shuffleQuestions: z.boolean().default(false),
    shuffleOptions: z.boolean().default(false),
    showResultToStudent: z.boolean().default(true)
  })
  .refine((v) => new Date(v.endsAt).getTime() > new Date(v.startsAt).getTime(), {
    message: 'endsAt must be after startsAt',
    path: ['endsAt']
  });

export class ExamService {
  constructor(
    private readonly examRepo: IExamRepository,
    private readonly questionRepo: IQuestionRepository,
    private readonly attemptChecker: IAttemptChecker
  ) {}

  async listExams(params: { page: number; pageSize: number; search?: string; status?: ExamStatus }) {
    const { items, total } = await this.examRepo.list(params);
    return {
      data: items,
      meta: { page: params.page, pageSize: params.pageSize, total }
    };
  }

  async listStudentExams(studentId: string): Promise<ExamRecord[]> {
    return this.examRepo.listForStudent(studentId);
  }

  async getExam(id: string, requester: { sub: string; role: 'ADMIN' | 'STUDENT' }) {
    const exam = await this.examRepo.findById(id);
    if (!exam) throw new AppError(404, 'EXAM_NOT_FOUND', 'Exam not found');

    if (requester.role === 'STUDENT') {
      const assigned = await this.examRepo.isStudentAssigned(id, requester.sub);
      if (!assigned || exam.status === 'DRAFT') {
        throw new AppError(403, 'FORBIDDEN', 'You are not assigned to this exam');
      }
      return exam;
    }

    const [questionIds, studentIds] = await Promise.all([
      this.examRepo.getQuestionIds(id),
      this.examRepo.getAssignedStudentIds(id)
    ]);
    return { ...exam, questionIds, studentIds };
  }

  async createExam(raw: unknown): Promise<ExamRecord> {
    const parsed = examPayloadSchema.parse(raw);
    return this.examRepo.create({
      id: crypto.randomUUID(),
      ...parsed
    });
  }

  async updateExam(id: string, raw: unknown): Promise<ExamRecord> {
    const existing = await this.examRepo.findById(id);
    if (!existing) throw new AppError(404, 'EXAM_NOT_FOUND', 'Exam not found');

    const parsed = examPayloadSchema.parse(raw);

    if (existing.status !== 'DRAFT') {
      const hasStarted = await this.attemptChecker.hasExamStarted(id);
      if (hasStarted) {
        const onlyExtendingEndsAt =
          parsed.title === existing.title &&
          parsed.instructions === existing.instructions &&
          parsed.durationMinutes === existing.durationMinutes &&
          new Date(parsed.startsAt).getTime() === new Date(existing.startsAt).getTime() &&
          parsed.marksPerQuestion === existing.marksPerQuestion &&
          parsed.negativeMarks === existing.negativeMarks &&
          parsed.passPercentage === existing.passPercentage &&
          parsed.shuffleQuestions === existing.shuffleQuestions &&
          parsed.shuffleOptions === existing.shuffleOptions &&
          parsed.showResultToStudent === existing.showResultToStudent &&
          new Date(parsed.endsAt).getTime() > new Date(existing.endsAt).getTime();

        if (!onlyExtendingEndsAt) {
          throw new AppError(
            409,
            'EXAM_ALREADY_STARTED',
            'Students have already started this exam. Only closing the exam or extending endsAt is allowed.'
          );
        }
      }
    }

    const updated = await this.examRepo.update(id, parsed);
    if (!updated) throw new AppError(404, 'EXAM_NOT_FOUND', 'Exam not found');
    return updated;
  }

  async deleteExam(id: string): Promise<void> {
    const existing = await this.examRepo.findById(id);
    if (!existing) throw new AppError(404, 'EXAM_NOT_FOUND', 'Exam not found');
    if (existing.status !== 'DRAFT') {
      const hasStarted = await this.attemptChecker.hasExamStarted(id);
      if (hasStarted) {
        throw new AppError(409, 'EXAM_ALREADY_STARTED', 'Cannot delete an exam that students have started');
      }
    }
    await this.examRepo.delete(id);
  }

  async setExamQuestions(id: string, questionIds: string[]): Promise<{ examId: string; questionIds: string[] }> {
    const existing = await this.examRepo.findById(id);
    if (!existing) throw new AppError(404, 'EXAM_NOT_FOUND', 'Exam not found');

    if (existing.status !== 'DRAFT') {
      const hasStarted = await this.attemptChecker.hasExamStarted(id);
      if (hasStarted) {
        throw new AppError(
          409,
          'EXAM_ALREADY_STARTED',
          'Cannot modify questions after students have started the exam'
        );
      }
    }

    const uniqueIds = Array.from(new Set(questionIds));
    const found = await this.questionRepo.findByIds(uniqueIds, false);
    if (found.length !== uniqueIds.length) {
      throw new AppError(422, 'INVALID_QUESTION_IDS', 'One or more questionIds do not exist or are deleted');
    }

    await this.examRepo.setQuestionIds(id, uniqueIds);
    return { examId: id, questionIds: uniqueIds };
  }

  async setExamAssignments(id: string, studentIds: string[]): Promise<{ examId: string; studentIds: string[] }> {
    const existing = await this.examRepo.findById(id);
    if (!existing) throw new AppError(404, 'EXAM_NOT_FOUND', 'Exam not found');
    const unique = Array.from(new Set(studentIds));
    await this.examRepo.setAssignedStudentIds(id, unique);
    return { examId: id, studentIds: unique };
  }

  async publishExam(id: string): Promise<ExamRecord> {
    const existing = await this.examRepo.findById(id);
    if (!existing) throw new AppError(404, 'EXAM_NOT_FOUND', 'Exam not found');
    if (existing.status === 'CLOSED') {
      throw new AppError(409, 'EXAM_CLOSED', 'Closed exams cannot be published');
    }

    const [questionIds, studentIds] = await Promise.all([
      this.examRepo.getQuestionIds(id),
      this.examRepo.getAssignedStudentIds(id)
    ]);

    const errors: string[] = [];
    if (questionIds.length === 0) errors.push('Exam must have at least 1 question');
    if (studentIds.length === 0) errors.push('Exam must have at least 1 assigned student');
    if (new Date(existing.endsAt).getTime() <= new Date(existing.startsAt).getTime()) {
      errors.push('Exam window is invalid (endsAt must be after startsAt)');
    }
    if (new Date(existing.endsAt).getTime() <= Date.now()) {
      errors.push('Exam endsAt must be in the future');
    }
    if (errors.length > 0) {
      throw new AppError(422, 'PUBLISH_VALIDATION_FAILED', 'Exam cannot be published', errors);
    }

    const updated = await this.examRepo.update(id, { status: 'PUBLISHED' });
    return updated!;
  }

  async closeExam(id: string): Promise<ExamRecord> {
    const existing = await this.examRepo.findById(id);
    if (!existing) throw new AppError(404, 'EXAM_NOT_FOUND', 'Exam not found');
    const updated = await this.examRepo.update(id, { status: 'CLOSED' });
    return updated!;
  }

  async getInternalExam(id: string): Promise<ExamRecord> {
    const existing = await this.examRepo.findById(id);
    if (!existing) throw new AppError(404, 'EXAM_NOT_FOUND', 'Exam not found');
    return existing;
  }

  async getInternalPaper(examId: string, studentId: string) {
    const exam = await this.examRepo.findById(examId);
    if (!exam) throw new AppError(404, 'EXAM_NOT_FOUND', 'Exam not found');
    if (exam.status !== 'PUBLISHED') {
      throw new AppError(409, 'EXAM_NOT_PUBLISHED', 'Exam is not currently published');
    }

    const assigned = await this.examRepo.isStudentAssigned(examId, studentId);
    if (!assigned) {
      throw new AppError(403, 'NOT_ASSIGNED', 'Student is not assigned to this exam');
    }

    const now = Date.now();
    if (now < new Date(exam.startsAt).getTime()) {
      throw new AppError(409, 'EXAM_NOT_STARTED', 'Exam has not started yet');
    }
    if (now >= new Date(exam.endsAt).getTime()) {
      throw new AppError(409, 'EXAM_ENDED', 'Exam window has ended');
    }

    const questionIds = await this.examRepo.getQuestionIds(examId);
    const questions = await this.questionRepo.findByIds(questionIds, true);
    const questionMap = new Map(questions.map((q) => [q.id, q]));
    const orderedQuestions = questionIds
      .map((qid) => questionMap.get(qid))
      .filter((q): q is NonNullable<typeof q> => Boolean(q))
      .map((q) => ({
        id: q.id,
        text: q.text,
        type: q.type,
        options: q.options,
        correct: q.correct,
        explanation: q.explanation,
        version: q.version
      }));

    return {
      exam,
      questions: orderedQuestions
    };
  }
}
