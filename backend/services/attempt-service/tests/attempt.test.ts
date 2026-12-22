import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { AppConfig } from '../src/config';
import {
  AttemptAnswerRecord,
  AttemptRecord,
  IAttemptRepository
} from '../src/repositories/attemptRepository';
import { AutoSubmitJob } from '../src/services/autoSubmitJob';
import { ExamPaperResponse } from '../src/services/internalClient';

class InMemoryAttemptRepo implements IAttemptRepository {
  private readonly attempts = new Map<string, AttemptRecord>();
  private readonly answers = new Map<string, Map<string, AttemptAnswerRecord>>();

  async findById(id: string) {
    return this.attempts.get(id) || null;
  }

  async findByExamAndStudent(examId: string, studentId: string) {
    for (const a of this.attempts.values()) {
      if (a.examId === examId && a.studentId === studentId) return a;
    }
    return null;
  }

  async listByStudent(studentId: string) {
    return Array.from(this.attempts.values()).filter((a) => a.studentId === studentId);
  }

  async listByExam(params: { examId: string; page: number; pageSize: number; search?: string }) {
    const items = Array.from(this.attempts.values()).filter((a) => a.examId === params.examId);
    return { items, total: items.length };
  }

  async countByExam(examId: string) {
    return Array.from(this.attempts.values()).filter((a) => a.examId === examId).length;
  }

  async create(input: Omit<AttemptRecord, 'createdAt' | 'updatedAt'>) {
    const now = new Date().toISOString();
    const rec: AttemptRecord = { ...input, createdAt: now, updatedAt: now };
    this.attempts.set(rec.id, rec);
    return rec;
  }

  async markSubmitted(id: string, status: 'SUBMITTED' | 'AUTO_SUBMITTED', submittedAt: Date) {
    const existing = this.attempts.get(id);
    if (!existing) return null;
    if (existing.status === 'IN_PROGRESS') {
      existing.status = status;
      existing.submittedAt = submittedAt.toISOString();
      existing.updatedAt = new Date().toISOString();
    }
    return existing;
  }

  async autoSubmitExpired(now: Date) {
    let count = 0;
    for (const a of this.attempts.values()) {
      if (a.status === 'IN_PROGRESS' && new Date(a.deadlineAt).getTime() <= now.getTime()) {
        a.status = 'AUTO_SUBMITTED';
        a.submittedAt = now.toISOString();
        count++;
      }
    }
    return count;
  }

  async getAnswers(attemptId: string) {
    return Array.from(this.answers.get(attemptId)?.values() || []);
  }

  async getAnswersForAttempts(attemptIds: string[]) {
    const map = new Map<string, AttemptAnswerRecord[]>();
    for (const id of attemptIds) map.set(id, await this.getAnswers(id));
    return map;
  }

  async upsertAnswerIfNewer(input: {
    attemptId: string;
    questionId: string;
    selected: string[];
    markedForReview: boolean;
    seq: number;
  }) {
    let byQ = this.answers.get(input.attemptId);
    if (!byQ) {
      byQ = new Map();
      this.answers.set(input.attemptId, byQ);
    }
    const existing = byQ.get(input.questionId);
    if (existing && existing.seq >= input.seq) {
      return { saved: false, answer: existing };
    }
    const next: AttemptAnswerRecord = {
      attemptId: input.attemptId,
      questionId: input.questionId,
      selected: input.selected,
      markedForReview: input.markedForReview,
      seq: input.seq,
      updatedAt: new Date().toISOString()
    };
    byQ.set(input.questionId, next);
    return { saved: true, answer: next };
  }

  async listSubmittedSince(since: Date | null) {
    return Array.from(this.attempts.values()).filter((a) => {
      if (a.status === 'IN_PROGRESS' || !a.submittedAt) return false;
      if (!since) return true;
      return new Date(a.submittedAt).getTime() >= since.getTime();
    });
  }
}

const config: AppConfig = {
  nodeEnv: 'test',
  port: 3003,
  dbHost: '127.0.0.1',
  dbPort: 3306,
  dbName: 'attempt_db',
  dbUser: 'attempt_user',
  dbPassword: '',
  dbSsl: false,
  jwtSecret: 'test-jwt-secret',
  internalApiKey: 'test-internal-key',
  authServiceUrl: 'http://auth-service:3001',
  examServiceUrl: 'http://exam-service:3002'
};

function makeCookie(role: 'ADMIN' | 'STUDENT', sub = 'student-1') {
  const token = jwt.sign(
    { sub, name: 'Aarav', email: 'aarav@college.edu', role },
    config.jwtSecret,
    { expiresIn: '1h' }
  );
  return [`token=${token}`];
}

describe('attempt-service', () => {
  let nowMs: number;
  let repo: InMemoryAttemptRepo;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    nowMs = Date.parse('2026-01-01T10:00:00.000Z');
    repo = new InMemoryAttemptRepo();

    const samplePaper: ExamPaperResponse = {
      exam: {
        id: 'exam-1',
        title: 'Cloud Quiz',
        instructions: 'No cheating',
        durationMinutes: 10,
        startsAt: '2026-01-01T09:50:00.000Z',
        endsAt: '2026-01-01T11:00:00.000Z',
        marksPerQuestion: 4,
        negativeMarks: 1,
        passPercentage: 40,
        shuffleQuestions: false,
        shuffleOptions: false,
        showResultToStudent: true
      },
      questions: [
        {
          id: 'q-1',
          text: 'What is EC2?',
          type: 'SINGLE',
          options: [
            { key: 'A', text: 'Storage' },
            { key: 'B', text: 'Compute' }
          ],
          correct: ['B'],
          explanation: 'Compute service',
          version: 1
        }
      ]
    };

    app = createApp({
      config,
      attemptRepo: repo,
      internalClient: {
        fetchExamPaper: async () => samplePaper,
        fetchStudentProfile: async () => ({ name: 'Aarav', email: 'aarav@college.edu' })
      },
      checkReadiness: async () => true,
      nowFn: () => new Date(nowMs)
    });
  });

  it('starts attempt without leaking answer keys, enforces seq ordering, and enforces deadline + 5s grace', async () => {
    const studentCookie = makeCookie('STUDENT', 'student-1');

    const startRes = await request(app)
      .post('/api/attempts')
      .set('Cookie', studentCookie)
      .set('X-Requested-With', 'exam-portal')
      .send({ examId: 'exam-1' });

    expect(startRes.status).toBe(200);
    const attemptId = startRes.body.data.id;
    expect(startRes.body.data.deadlineAt).toBe('2026-01-01T10:10:00.000Z');
    expect(startRes.body.data.questions[0].correct).toBeUndefined();
    expect(startRes.body.data.questions[0].explanation).toBeUndefined();

    // Save seq 2
    const save2 = await request(app)
      .put(`/api/attempts/${attemptId}/answers/q-1`)
      .set('Cookie', studentCookie)
      .set('X-Requested-With', 'exam-portal')
      .send({ selected: ['B'], markedForReview: false, seq: 2 });
    expect(save2.status).toBe(200);
    expect(save2.body.data.saved).toBe(true);

    // Out-of-order seq 1 must be ignored
    const save1 = await request(app)
      .put(`/api/attempts/${attemptId}/answers/q-1`)
      .set('Cookie', studentCookie)
      .set('X-Requested-With', 'exam-portal')
      .send({ selected: ['A'], markedForReview: true, seq: 1 });
    expect(save1.status).toBe(200);
    expect(save1.body.data.ignored).toBe(true);
    expect(save1.body.data.answer.selected).toEqual(['B']);

    // Within 5s grace period (10:10:04) -> allowed
    nowMs = Date.parse('2026-01-01T10:10:04.000Z');
    const saveGrace = await request(app)
      .put(`/api/attempts/${attemptId}/answers/q-1`)
      .set('Cookie', studentCookie)
      .set('X-Requested-With', 'exam-portal')
      .send({ selected: ['A'], markedForReview: false, seq: 3 });
    expect(saveGrace.status).toBe(200);

    // Past 5s grace period (10:10:06) -> rejected
    nowMs = Date.parse('2026-01-01T10:10:06.000Z');
    const saveLate = await request(app)
      .put(`/api/attempts/${attemptId}/answers/q-1`)
      .set('Cookie', studentCookie)
      .set('X-Requested-With', 'exam-portal')
      .send({ selected: ['B'], markedForReview: false, seq: 4 });
    expect(saveLate.status).toBe(409);
    expect(saveLate.body.error.code).toBe('DEADLINE_EXCEEDED');
  });

  it('auto-submits expired attempts via background job and exposes them to /internal/attempts/submitted', async () => {
    const studentCookie = makeCookie('STUDENT', 'student-1');

    const startRes = await request(app)
      .post('/api/attempts')
      .set('Cookie', studentCookie)
      .set('X-Requested-With', 'exam-portal')
      .send({ examId: 'exam-1' });
    const attemptId = startRes.body.data.id;

    nowMs = Date.parse('2026-01-01T10:11:00.000Z');
    const job = new AutoSubmitJob(repo, 15_000, () => new Date(nowMs));
    const count = await job.runOnce();
    expect(count).toBe(1);

    const internalRes = await request(app)
      .get('/internal/attempts/submitted')
      .set('X-Internal-Key', config.internalApiKey);
    expect(internalRes.status).toBe(200);
    expect(internalRes.body.data).toHaveLength(1);
    expect(internalRes.body.data[0].id).toBe(attemptId);
    expect(internalRes.body.data[0].status).toBe('AUTO_SUBMITTED');
  });
});
