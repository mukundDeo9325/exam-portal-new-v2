import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { AppConfig } from '../src/config';
import { ExamInput, ExamRecord, ExamStatus, IExamRepository } from '../src/repositories/examRepository';
import {
  IQuestionRepository,
  ListQuestionsParams,
  QuestionInput,
  QuestionRecord
} from '../src/repositories/questionRepository';

class InMemoryQuestionRepo implements IQuestionRepository {
  private readonly store = new Map<string, QuestionRecord>();

  async list(params: ListQuestionsParams) {
    let items = Array.from(this.store.values()).filter((q) => !q.deletedAt);
    if (params.subject) items = items.filter((q) => q.subject === params.subject);
    if (params.topic) items = items.filter((q) => q.topic === params.topic);
    if (params.difficulty) items = items.filter((q) => q.difficulty === params.difficulty);
    const total = items.length;
    const start = (params.page - 1) * params.pageSize;
    return { items: items.slice(start, start + params.pageSize), total };
  }

  async listAllActive() {
    return Array.from(this.store.values()).filter((q) => !q.deletedAt);
  }

  async findById(id: string, includeDeleted = false) {
    const q = this.store.get(id) || null;
    if (!q || (!includeDeleted && q.deletedAt)) return null;
    return q;
  }

  async findByIds(ids: string[], includeDeleted = false) {
    return ids
      .map((id) => this.store.get(id))
      .filter((q): q is QuestionRecord => Boolean(q && (includeDeleted || !q.deletedAt)));
  }

  async findActiveFingerprints(fingerprints: string[]) {
    const set = new Set<string>();
    for (const q of this.store.values()) {
      if (!q.deletedAt && fingerprints.includes(q.fingerprint)) set.add(q.fingerprint);
    }
    return set;
  }

  async create(input: QuestionInput & { id: string; fingerprint: string }) {
    const now = new Date().toISOString();
    const rec: QuestionRecord = { ...input, version: 1, deletedAt: null, createdAt: now, updatedAt: now };
    this.store.set(rec.id, rec);
    return rec;
  }

  async bulkCreateInTransaction(items: (QuestionInput & { id: string; fingerprint: string })[]) {
    for (const item of items) await this.create(item);
    return items.length;
  }

  async update(id: string, input: QuestionInput & { fingerprint: string }) {
    const existing = await this.findById(id, false);
    if (!existing) return null;
    const updated: QuestionRecord = {
      ...existing,
      ...input,
      version: existing.version + 1,
      updatedAt: new Date().toISOString()
    };
    this.store.set(id, updated);
    return updated;
  }

  async softDelete(id: string) {
    const existing = await this.findById(id, false);
    if (!existing) return false;
    existing.deletedAt = new Date().toISOString();
    return true;
  }
}

class InMemoryExamRepo implements IExamRepository {
  private readonly exams = new Map<string, ExamRecord>();
  private readonly examQuestions = new Map<string, string[]>();
  private readonly assignments = new Map<string, Set<string>>();

  async list(params: { page: number; pageSize: number; search?: string; status?: ExamStatus }) {
    let items = Array.from(this.exams.values());
    if (params.status) items = items.filter((e) => e.status === params.status);
    return { items, total: items.length };
  }

  async listForStudent(studentId: string) {
    return Array.from(this.exams.values()).filter(
      (e) => e.status !== 'DRAFT' && this.assignments.get(e.id)?.has(studentId)
    );
  }

  async findById(id: string) {
    return this.exams.get(id) || null;
  }

  async create(input: ExamInput & { id: string }) {
    const now = new Date().toISOString();
    const rec: ExamRecord = { ...input, status: 'DRAFT', createdAt: now, updatedAt: now };
    this.exams.set(rec.id, rec);
    return rec;
  }

  async update(id: string, input: Partial<ExamInput & { status: ExamStatus }>) {
    const existing = this.exams.get(id);
    if (!existing) return null;
    const updated: ExamRecord = { ...existing, ...input, updatedAt: new Date().toISOString() };
    this.exams.set(id, updated);
    return updated;
  }

  async delete(id: string) {
    return this.exams.delete(id);
  }

  async getQuestionIds(examId: string) {
    return this.examQuestions.get(examId) || [];
  }

  async setQuestionIds(examId: string, questionIds: string[]) {
    this.examQuestions.set(examId, [...questionIds]);
  }

  async getAssignedStudentIds(examId: string) {
    return Array.from(this.assignments.get(examId) || []);
  }

  async setAssignedStudentIds(examId: string, studentIds: string[]) {
    this.assignments.set(examId, new Set(studentIds));
  }

  async isStudentAssigned(examId: string, studentId: string) {
    return Boolean(this.assignments.get(examId)?.has(studentId));
  }
}

const config: AppConfig = {
  nodeEnv: 'test',
  port: 3002,
  dbHost: '127.0.0.1',
  dbPort: 3306,
  dbName: 'exam_db',
  dbUser: 'exam_user',
  dbPassword: '',
  dbSsl: false,
  jwtSecret: 'test-jwt-secret',
  internalApiKey: 'test-internal-key',
  attemptServiceUrl: 'http://attempt-service:3003',
  awsRegion: 'ap-south-1',
  s3Bucket: ''
};

function makeCookie(role: 'ADMIN' | 'STUDENT', sub = 'user-1') {
  const token = jwt.sign(
    { sub, name: role, email: `${sub}@college.edu`, role },
    config.jwtSecret,
    { expiresIn: '1h' }
  );
  return [`token=${token}`];
}

describe('exam-service', () => {
  let hasStarted = false;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    hasStarted = false;
    app = createApp({
      config,
      questionRepo: new InMemoryQuestionRepo(),
      examRepo: new InMemoryExamRepo(),
      attemptChecker: { hasExamStarted: async () => hasStarted },
      s3Uploader: { uploadIfConfigured: async () => {} },
      checkReadiness: async () => true
    });
  });

  it('validates question import with dryRun, row errors, and duplicate detection', async () => {
    const adminCookie = makeCookie('ADMIN', 'admin-1');
    const payload = [
      {
        subject: 'Cloud',
        topic: 'EC2',
        difficulty: 'EASY',
        type: 'SINGLE',
        text: 'What is EC2?',
        options: [
          { key: 'A', text: 'Storage' },
          { key: 'B', text: 'Compute' }
        ],
        correct: ['B'],
        explanation: 'Elastic Compute Cloud'
      },
      {
        subject: 'Cloud',
        topic: 'EC2',
        difficulty: 'EASY',
        type: 'SINGLE',
        text: 'What is EC2?',
        options: [
          { key: 'A', text: 'Storage' },
          { key: 'B', text: 'Compute' }
        ],
        correct: ['B'],
        explanation: 'Duplicate'
      },
      {
        subject: 'Cloud',
        topic: 'S3',
        difficulty: 'EASY',
        type: 'MULTIPLE',
        text: 'Invalid multiple with 1 correct',
        options: [
          { key: 'A', text: 'One' },
          { key: 'B', text: 'Two' }
        ],
        correct: ['A'],
        explanation: ''
      }
    ];

    const dry = await request(app)
      .post('/api/questions/import?dryRun=true')
      .set('Cookie', adminCookie)
      .set('X-Requested-With', 'exam-portal')
      .attach('file', Buffer.from(JSON.stringify(payload)), 'questions.json');

    expect(dry.status).toBe(200);
    expect(dry.body.data.valid).toBe(1);
    expect(dry.body.data.duplicates).toBe(1);
    expect(dry.body.data.invalid).toBe(1);

    const listAfterDry = await request(app).get('/api/questions').set('Cookie', adminCookie);
    expect(listAfterDry.body.meta.total).toBe(0);

    const real = await request(app)
      .post('/api/questions/import?dryRun=false')
      .set('Cookie', adminCookie)
      .set('X-Requested-With', 'exam-portal')
      .attach('file', Buffer.from(JSON.stringify(payload)), 'questions.json');
    expect(real.status).toBe(200);
    expect(real.body.data.valid).toBe(1);
  });

  it('never leaks answer keys to students and blocks edits after exam has started except endsAt extension and close', async () => {
    const adminCookie = makeCookie('ADMIN', 'admin-1');
    const studentCookie = makeCookie('STUDENT', 'student-1');

    const qRes = await request(app)
      .post('/api/questions')
      .set('Cookie', adminCookie)
      .set('X-Requested-With', 'exam-portal')
      .send({
        subject: 'DB',
        topic: 'SQL',
        difficulty: 'EASY',
        type: 'SINGLE',
        text: 'Which command reads rows?',
        options: [
          { key: 'A', text: 'SELECT' },
          { key: 'B', text: 'DROP' }
        ],
        correct: ['A'],
        explanation: 'SELECT queries data'
      });
    const qId = qRes.body.data.id;

    const startsAt = new Date(Date.now() - 60_000).toISOString();
    const endsAt = new Date(Date.now() + 3600_000).toISOString();
    const examPayload = {
      title: 'Midterm',
      instructions: 'Read carefully',
      durationMinutes: 30,
      startsAt,
      endsAt,
      marksPerQuestion: 2,
      negativeMarks: 0.5,
      passPercentage: 40,
      shuffleQuestions: false,
      shuffleOptions: false,
      showResultToStudent: true
    };

    const eRes = await request(app)
      .post('/api/exams')
      .set('Cookie', adminCookie)
      .set('X-Requested-With', 'exam-portal')
      .send(examPayload);
    const examId = eRes.body.data.id;

    await request(app)
      .put(`/api/exams/${examId}/questions`)
      .set('Cookie', adminCookie)
      .set('X-Requested-With', 'exam-portal')
      .send({ questionIds: [qId] });

    await request(app)
      .put(`/api/exams/${examId}/assignments`)
      .set('Cookie', adminCookie)
      .set('X-Requested-With', 'exam-portal')
      .send({ studentIds: ['student-1'] });

    const pub = await request(app)
      .post(`/api/exams/${examId}/publish`)
      .set('Cookie', adminCookie)
      .set('X-Requested-With', 'exam-portal');
    expect(pub.status).toBe(200);

    const studentExam = await request(app)
      .get(`/api/exams/${examId}`)
      .set('Cookie', studentCookie);
    expect(studentExam.status).toBe(200);
    expect(studentExam.body.data.questions).toBeUndefined();
    expect(studentExam.body.data.correct).toBeUndefined();

    const forbiddenQuestions = await request(app)
      .get('/api/questions')
      .set('Cookie', studentCookie);
    expect(forbiddenQuestions.status).toBe(403);

    hasStarted = true;
    const blockedTitleEdit = await request(app)
      .put(`/api/exams/${examId}`)
      .set('Cookie', adminCookie)
      .set('X-Requested-With', 'exam-portal')
      .send({ ...examPayload, title: 'Changed Title' });
    expect(blockedTitleEdit.status).toBe(409);

    const extendedEndsAt = new Date(Date.now() + 7200_000).toISOString();
    const allowedExtend = await request(app)
      .put(`/api/exams/${examId}`)
      .set('Cookie', adminCookie)
      .set('X-Requested-With', 'exam-portal')
      .send({ ...examPayload, endsAt: extendedEndsAt });
    expect(allowedExtend.status).toBe(200);

    const closed = await request(app)
      .post(`/api/exams/${examId}/close`)
      .set('Cookie', adminCookie)
      .set('X-Requested-With', 'exam-portal');
    expect(closed.status).toBe(200);
    expect(closed.body.data.status).toBe('CLOSED');
  });
});
