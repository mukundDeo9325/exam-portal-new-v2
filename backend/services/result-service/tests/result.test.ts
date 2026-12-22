import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { AppConfig } from '../src/config';
import { IResultRepository, RegradeAuditRecord, ResultRecord } from '../src/repositories/resultRepository';
import { sanitizeSpreadsheetCell } from '../src/services/exportService';
import { InternalQuestionKey, SubmittedAttemptPayload } from '../src/services/internalClient';
import { scoreAttempt, ScoredQuestionDetail } from '../src/services/scoringEngine';
import { ScoringJob } from '../src/services/scoringJob';

class InMemoryResultRepo implements IResultRepository {
  public readonly results = new Map<string, ResultRecord>();
  public readonly audits: RegradeAuditRecord[] = [];
  private readonly cursors = new Map<string, string>();

  async insertIfNotExists(input: Omit<ResultRecord, 'createdAt' | 'updatedAt'>) {
    for (const r of this.results.values()) {
      if (r.attemptId === input.attemptId) return false;
    }
    const now = new Date().toISOString();
    this.results.set(input.id, { ...input, createdAt: now, updatedAt: now });
    return true;
  }

  async findByAttemptId(attemptId: string) {
    for (const r of this.results.values()) {
      if (r.attemptId === attemptId) return r;
    }
    return null;
  }

  async listVisibleForStudent(studentId: string) {
    return Array.from(this.results.values()).filter(
      (r) => r.studentId === studentId && r.published && r.showResultToStudent
    );
  }

  async listByExam(params: { examId: string; page: number; pageSize: number; search?: string }) {
    const items = Array.from(this.results.values()).filter((r) => r.examId === params.examId);
    return { items, total: items.length };
  }

  async listAllByExam(examId: string) {
    return Array.from(this.results.values()).filter((r) => r.examId === examId);
  }

  async listAll() {
    return Array.from(this.results.values());
  }

  async publishByExam(examId: string, showResultToStudent?: boolean) {
    let count = 0;
    const now = new Date().toISOString();
    for (const r of this.results.values()) {
      if (r.examId === examId) {
        r.published = true;
        r.publishedAt = now;
        if (typeof showResultToStudent === 'boolean') r.showResultToStudent = showResultToStudent;
        count++;
      }
    }
    return count;
  }

  async updateScore(
    id: string,
    patch: {
      attemptedCount: number;
      correctCount: number;
      wrongCount: number;
      unansweredCount: number;
      score: number;
      maxScore: number;
      percentage: number;
      passed: boolean;
      details: ScoredQuestionDetail[];
    }
  ) {
    const existing = this.results.get(id);
    if (!existing) return;
    Object.assign(existing, patch, { updatedAt: new Date().toISOString() });
  }

  async createRegradeAudit(audit: Omit<RegradeAuditRecord, 'createdAt'>) {
    this.audits.push({ ...audit, createdAt: new Date().toISOString() });
  }

  async getSyncCursor(key: string) {
    return this.cursors.get(key) || null;
  }

  async setSyncCursor(key: string, value: string) {
    this.cursors.set(key, value);
  }
}

const config: AppConfig = {
  nodeEnv: 'test',
  port: 3004,
  dbHost: '127.0.0.1',
  dbPort: 3306,
  dbName: 'result_db',
  dbUser: 'result_user',
  dbPassword: '',
  dbSsl: false,
  jwtSecret: 'test-jwt-secret',
  internalApiKey: 'test-internal-key',
  attemptServiceUrl: 'http://attempt-service:3003',
  examServiceUrl: 'http://exam-service:3002',
  awsRegion: 'ap-south-1',
  s3Bucket: '',
  snsTopicArn: ''
};

function makeCookie(role: 'ADMIN' | 'STUDENT', sub: string) {
  const token = jwt.sign(
    { sub, name: sub, email: `${sub}@college.edu`, role },
    config.jwtSecret,
    { expiresIn: '1h' }
  );
  return [`token=${token}`];
}

describe('result-service', () => {
  let repo: InMemoryResultRepo;
  let latestKeys: InternalQuestionKey[];
  let submittedAttempts: SubmittedAttemptPayload[];
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    repo = new InMemoryResultRepo();
    submittedAttempts = [
      {
        id: 'attempt-1',
        examId: 'exam-1',
        studentId: 'student-1',
        studentName: '=SUM(A1:A2)',
        studentEmail: 'student1@college.edu',
        examTitle: 'Cloud Final',
        status: 'SUBMITTED',
        submittedAt: '2026-01-01T10:20:00.000Z',
        paperSnapshot: {
          exam: {
            id: 'exam-1',
            title: 'Cloud Final',
            marksPerQuestion: 4,
            negativeMarks: 1,
            passPercentage: 40,
            showResultToStudent: true
          },
          questions: [
            {
              id: 'q-1',
              text: 'Q1',
              type: 'SINGLE',
              options: [{ key: 'A', text: 'A' }, { key: 'B', text: 'B' }],
              correct: ['B'],
              explanation: 'B is right'
            },
            {
              id: 'q-2',
              text: 'Q2',
              type: 'MULTIPLE',
              options: [{ key: 'A', text: 'A' }, { key: 'B', text: 'B' }, { key: 'C', text: 'C' }],
              correct: ['A', 'C'],
              explanation: 'A and C'
            },
            {
              id: 'q-3',
              text: 'Q3',
              type: 'SINGLE',
              options: [{ key: 'A', text: 'A' }, { key: 'B', text: 'B' }],
              correct: ['A'],
              explanation: 'A is right'
            }
          ]
        },
        answers: [
          { questionId: 'q-1', selected: ['B'] }, // +4
          { questionId: 'q-2', selected: ['A'] } // wrong (no partial marks): -1
          // q-3 unanswered: 0
        ]
      }
    ];
    latestKeys = [
      { id: 'q-1', correct: ['B'], explanation: 'B is right', version: 1 },
      { id: 'q-2', correct: ['A'], explanation: 'Corrected key to A', version: 2 },
      { id: 'q-3', correct: ['A'], explanation: 'A is right', version: 1 }
    ];

    app = createApp({
      config,
      resultRepo: repo,
      internalClient: {
        fetchSubmittedAttempts: async () => submittedAttempts,
        fetchQuestionsByIds: async () => latestKeys,
        fetchExamMetadata: async () => ({ id: 'exam-1', title: 'Cloud Final', showResultToStudent: true })
      },
      awsNotifier: {
        uploadExportToS3: async () => {},
        publishAdminAlert: async () => {}
      },
      checkReadiness: async () => true
    });
  });

  it('scores exact match, negative marks, no partial marks, and unanswered = 0', () => {
    const scored = scoreAttempt({
      questions: submittedAttempts[0].paperSnapshot.questions,
      answers: submittedAttempts[0].answers,
      marksPerQuestion: 4,
      negativeMarks: 1,
      passPercentage: 40
    });

    expect(scored.score).toBe(3); // +4 - 1 + 0
    expect(scored.maxScore).toBe(12);
    expect(scored.correctCount).toBe(1);
    expect(scored.wrongCount).toBe(1);
    expect(scored.unansweredCount).toBe(1);
    expect(scored.percentage).toBe(25);
    expect(scored.passed).toBe(false);
  });

  it('is idempotent on repeat scoring, gates student visibility until publish, and supports regrade with audit', async () => {
    const job = new ScoringJob(repo, {
      fetchSubmittedAttempts: async () => submittedAttempts,
      fetchQuestionsByIds: async () => latestKeys,
      fetchExamMetadata: async () => null
    });

    const firstRun = await job.runOnce();
    expect(firstRun.newlyScored).toBe(1);
    const secondRun = await job.runOnce();
    expect(secondRun.newlyScored).toBe(0);

    const studentCookie = makeCookie('STUDENT', 'student-1');
    const adminCookie = makeCookie('ADMIN', 'admin-1');

    // Before publish, student sees nothing
    const beforePub = await request(app).get('/api/results/mine').set('Cookie', studentCookie);
    expect(beforePub.status).toBe(200);
    expect(beforePub.body.data).toHaveLength(0);

    // Publish results
    const pub = await request(app)
      .post('/api/results/publish')
      .set('Cookie', adminCookie)
      .set('X-Requested-With', 'exam-portal')
      .send({ examId: 'exam-1' });
    expect(pub.status).toBe(200);

    const afterPub = await request(app).get('/api/results/mine/attempt-1').set('Cookie', studentCookie);
    expect(afterPub.status).toBe(200);
    expect(afterPub.body.data.score).toBe(3);

    // Regrade applies corrected answer key (q-2 now ['A'] -> +4 instead of -1 => score becomes 8)
    const regrade = await request(app)
      .post('/api/results/regrade')
      .set('Cookie', adminCookie)
      .set('X-Requested-With', 'exam-portal')
      .send({ examId: 'exam-1' });
    expect(regrade.status).toBe(200);
    expect(regrade.body.data.changedScores).toBe(1);
    expect(repo.audits).toHaveLength(1);

    const afterRegrade = await request(app)
      .get('/api/results/mine/attempt-1')
      .set('Cookie', studentCookie);
    expect(afterRegrade.body.data.score).toBe(8);
    expect(afterRegrade.body.data.passed).toBe(true);
  });

  it('protects CSV exports against formula injection', async () => {
    expect(sanitizeSpreadsheetCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(sanitizeSpreadsheetCell('+123')).toBe("'+123");
    expect(sanitizeSpreadsheetCell('Aarav')).toBe('Aarav');

    const job = new ScoringJob(repo, {
      fetchSubmittedAttempts: async () => submittedAttempts,
      fetchQuestionsByIds: async () => latestKeys,
      fetchExamMetadata: async () => null
    });
    await job.runOnce();

    const adminCookie = makeCookie('ADMIN', 'admin-1');
    const csvRes = await request(app)
      .get('/api/results/export?examId=exam-1&format=csv')
      .set('Cookie', adminCookie);
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain("'=SUM(A1:A2)");
  });
});
