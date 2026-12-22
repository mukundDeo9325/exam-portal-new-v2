import crypto from 'crypto';
import { AuthTokenClaims } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import {
  AttemptAnswerRecord,
  AttemptRecord,
  IAttemptRepository,
  PaperSnapshot,
  SnapshotQuestion
} from '../repositories/attemptRepository';
import { IInternalClient } from './internalClient';

const DEADLINE_GRACE_MS = 5000;

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function sanitizeAttemptForStudent(
  attempt: AttemptRecord,
  answers: AttemptAnswerRecord[],
  now = new Date()
) {
  return {
    id: attempt.id,
    examId: attempt.examId,
    title: attempt.examTitle,
    status: attempt.status,
    serverTime: now.toISOString(),
    deadlineAt: attempt.deadlineAt,
    questions: attempt.paperSnapshot.questions.map((q) => ({
      id: q.id,
      text: q.text,
      type: q.type,
      options: q.options.map((o) => ({ key: o.key, text: o.text }))
    })),
    answers: answers.map((a) => ({
      questionId: a.questionId,
      selected: a.selected,
      markedForReview: a.markedForReview,
      seq: a.seq
    }))
  };
}

export class AttemptService {
  constructor(
    private readonly attemptRepo: IAttemptRepository,
    private readonly internalClient: IInternalClient,
    private readonly nowFn: () => Date = () => new Date()
  ) {}

  async startOrResume(examId: string, user: AuthTokenClaims) {
    const existing = await this.attemptRepo.findByExamAndStudent(examId, user.sub);
    if (existing) {
      const answers = await this.attemptRepo.getAnswers(existing.id);
      return sanitizeAttemptForStudent(existing, answers, this.nowFn());
    }

    const paper = await this.internalClient.fetchExamPaper(examId, user.sub);
    const profile = await this.internalClient.fetchStudentProfile(user.sub);
    const studentName = profile?.name || user.name;
    const studentEmail = profile?.email || user.email;

    const now = this.nowFn();
    const durationDeadline = now.getTime() + paper.exam.durationMinutes * 60_000;
    const examEndsMs = new Date(paper.exam.endsAt).getTime();
    const deadlineAt = new Date(Math.min(durationDeadline, examEndsMs));

    if (deadlineAt.getTime() <= now.getTime()) {
      throw new AppError(409, 'EXAM_ENDED', 'Exam window has ended');
    }

    let questions: SnapshotQuestion[] = paper.questions.map((q) => ({
      ...q,
      options: paper.exam.shuffleOptions ? shuffleArray(q.options) : [...q.options]
    }));
    if (paper.exam.shuffleQuestions) {
      questions = shuffleArray(questions);
    }

    const snapshot: PaperSnapshot = {
      exam: paper.exam,
      student: { id: user.sub, name: studentName, email: studentEmail },
      questions
    };

    try {
      const created = await this.attemptRepo.create({
        id: crypto.randomUUID(),
        examId: paper.exam.id,
        studentId: user.sub,
        studentName,
        studentEmail,
        examTitle: paper.exam.title,
        status: 'IN_PROGRESS',
        startedAt: now.toISOString(),
        deadlineAt: deadlineAt.toISOString(),
        submittedAt: null,
        paperSnapshot: snapshot
      });
      return sanitizeAttemptForStudent(created, [], now);
    } catch {
      const raceExisting = await this.attemptRepo.findByExamAndStudent(examId, user.sub);
      if (raceExisting) {
        const answers = await this.attemptRepo.getAnswers(raceExisting.id);
        return sanitizeAttemptForStudent(raceExisting, answers, this.nowFn());
      }
      throw new AppError(500, 'ATTEMPT_CREATE_FAILED', 'Could not start exam attempt');
    }
  }

  async listMine(studentId: string) {
    const attempts = await this.attemptRepo.listByStudent(studentId);
    return attempts.map((a) => ({
      id: a.id,
      examId: a.examId,
      title: a.examTitle,
      status: a.status,
      startedAt: a.startedAt,
      deadlineAt: a.deadlineAt,
      submittedAt: a.submittedAt
    }));
  }

  async getAttempt(attemptId: string, user: AuthTokenClaims) {
    const attempt = await this.attemptRepo.findById(attemptId);
    if (!attempt) throw new AppError(404, 'ATTEMPT_NOT_FOUND', 'Attempt not found');
    if (user.role === 'STUDENT' && attempt.studentId !== user.sub) {
      throw new AppError(403, 'FORBIDDEN', 'You can only access your own attempt');
    }
    const answers = await this.attemptRepo.getAnswers(attempt.id);
    return sanitizeAttemptForStudent(attempt, answers, this.nowFn());
  }

  async saveAnswer(
    attemptId: string,
    questionId: string,
    user: AuthTokenClaims,
    payload: { selected: string[]; markedForReview: boolean; seq: number }
  ) {
    const attempt = await this.attemptRepo.findById(attemptId);
    if (!attempt) throw new AppError(404, 'ATTEMPT_NOT_FOUND', 'Attempt not found');
    if (attempt.studentId !== user.sub) {
      throw new AppError(403, 'FORBIDDEN', 'You can only update your own attempt');
    }
    if (attempt.status !== 'IN_PROGRESS') {
      throw new AppError(409, 'ATTEMPT_ALREADY_SUBMITTED', 'Attempt has already been submitted');
    }

    const nowMs = this.nowFn().getTime();
    const deadlineMs = new Date(attempt.deadlineAt).getTime();
    if (nowMs > deadlineMs + DEADLINE_GRACE_MS) {
      throw new AppError(409, 'DEADLINE_EXCEEDED', 'Exam deadline has passed');
    }

    const question = attempt.paperSnapshot.questions.find((q) => q.id === questionId);
    if (!question) {
      throw new AppError(404, 'QUESTION_NOT_IN_ATTEMPT', 'Question does not belong to this attempt');
    }

    const validKeys = new Set(question.options.map((o) => o.key));
    const normalizedSelected = Array.from(new Set(payload.selected.map((k) => k.toUpperCase()))).sort();
    for (const key of normalizedSelected) {
      if (!validKeys.has(key)) {
        throw new AppError(422, 'INVALID_OPTION_KEY', `Invalid option key "${key}"`);
      }
    }
    if (question.type === 'SINGLE' && normalizedSelected.length > 1) {
      throw new AppError(422, 'SINGLE_CHOICE_ONLY', 'Only one option may be selected for a SINGLE question');
    }

    const result = await this.attemptRepo.upsertAnswerIfNewer({
      attemptId,
      questionId,
      selected: normalizedSelected,
      markedForReview: payload.markedForReview,
      seq: payload.seq
    });

    return {
      saved: result.saved,
      ignored: !result.saved,
      answer: {
        questionId: result.answer.questionId,
        selected: result.answer.selected,
        markedForReview: result.answer.markedForReview,
        seq: result.answer.seq
      }
    };
  }

  async submitAttempt(attemptId: string, user: AuthTokenClaims) {
    const attempt = await this.attemptRepo.findById(attemptId);
    if (!attempt) throw new AppError(404, 'ATTEMPT_NOT_FOUND', 'Attempt not found');
    if (attempt.studentId !== user.sub) {
      throw new AppError(403, 'FORBIDDEN', 'You can only submit your own attempt');
    }

    if (attempt.status !== 'IN_PROGRESS') {
      return {
        id: attempt.id,
        examId: attempt.examId,
        status: attempt.status,
        submittedAt: attempt.submittedAt
      };
    }

    const now = this.nowFn();
    const updated = await this.attemptRepo.markSubmitted(attempt.id, 'SUBMITTED', now);
    return {
      id: updated!.id,
      examId: updated!.examId,
      status: updated!.status,
      submittedAt: updated!.submittedAt
    };
  }

  async listAdminMonitor(params: { examId: string; page: number; pageSize: number; search?: string }) {
    const { items, total } = await this.attemptRepo.listByExam(params);
    const answersMap = await this.attemptRepo.getAnswersForAttempts(items.map((i) => i.id));
    const data = items.map((a) => {
      const answers = answersMap.get(a.id) || [];
      const answeredCount = answers.filter((ans) => ans.selected.length > 0).length;
      return {
        id: a.id,
        examId: a.examId,
        studentId: a.studentId,
        studentName: a.studentName,
        studentEmail: a.studentEmail,
        status: a.status,
        startedAt: a.startedAt,
        deadlineAt: a.deadlineAt,
        submittedAt: a.submittedAt,
        answeredCount,
        totalQuestions: a.paperSnapshot.questions.length
      };
    });

    return {
      data,
      meta: { page: params.page, pageSize: params.pageSize, total }
    };
  }

  async hasExamStarted(examId: string) {
    const count = await this.attemptRepo.countByExam(examId);
    return { hasStarted: count > 0, count };
  }

  async listSubmittedInternal(since?: string) {
    let sinceDate: Date | null = null;
    if (since && since.trim()) {
      const parsed = new Date(since);
      if (Number.isNaN(parsed.getTime())) {
        throw new AppError(400, 'INVALID_SINCE', 'Query parameter "since" must be a valid ISO timestamp');
      }
      sinceDate = parsed;
    }

    const attempts = await this.attemptRepo.listSubmittedSince(sinceDate);
    const answersMap = await this.attemptRepo.getAnswersForAttempts(attempts.map((a) => a.id));

    return attempts.map((a) => ({
      id: a.id,
      examId: a.examId,
      studentId: a.studentId,
      studentName: a.studentName,
      studentEmail: a.studentEmail,
      examTitle: a.examTitle,
      status: a.status,
      startedAt: a.startedAt,
      deadlineAt: a.deadlineAt,
      submittedAt: a.submittedAt,
      paperSnapshot: a.paperSnapshot,
      answers: (answersMap.get(a.id) || []).map((ans) => ({
        questionId: ans.questionId,
        selected: ans.selected,
        markedForReview: ans.markedForReview,
        seq: ans.seq
      }))
    }));
  }
}
