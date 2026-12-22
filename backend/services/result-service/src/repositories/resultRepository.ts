import { Knex } from 'knex';
import { ScoredQuestionDetail } from '../services/scoringEngine';

export interface ResultRecord {
  id: string;
  attemptId: string;
  examId: string;
  examTitle: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  totalQuestions: number;
  attemptedCount: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  score: number;
  maxScore: number;
  percentage: number;
  passed: boolean;
  passPercentage: number;
  marksPerQuestion: number;
  negativeMarks: number;
  published: boolean;
  publishedAt: string | null;
  showResultToStudent: boolean;
  submittedAt: string;
  details: ScoredQuestionDetail[];
  createdAt: string;
  updatedAt: string;
}

export interface RegradeAuditRecord {
  id: string;
  examId: string;
  triggeredBy: string;
  affectedAttempts: number;
  changedScores: number;
  details: unknown;
  createdAt: string;
}

interface ResultRow {
  id: string;
  attempt_id: string;
  exam_id: string;
  exam_title: string;
  student_id: string;
  student_name: string;
  student_email: string;
  total_questions: number;
  attempted_count: number;
  correct_count: number;
  wrong_count: number;
  unanswered_count: number;
  score: string | number;
  max_score: string | number;
  percentage: string | number;
  passed: number | boolean;
  pass_percentage: string | number;
  marks_per_question: string | number;
  negative_marks: string | number;
  published: number | boolean;
  published_at: Date | string | null;
  show_result_to_student: number | boolean;
  submitted_at: Date | string;
  details_json: string | ScoredQuestionDetail[];
  created_at: Date | string;
  updated_at: Date | string;
}

function toIso(val: Date | string): string {
  return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
}

function parseJson<T>(val: string | T): T {
  return typeof val === 'string' ? (JSON.parse(val) as T) : val;
}

function mapRow(row: ResultRow): ResultRecord {
  return {
    id: row.id,
    attemptId: row.attempt_id,
    examId: row.exam_id,
    examTitle: row.exam_title,
    studentId: row.student_id,
    studentName: row.student_name,
    studentEmail: row.student_email,
    totalQuestions: Number(row.total_questions),
    attemptedCount: Number(row.attempted_count),
    correctCount: Number(row.correct_count),
    wrongCount: Number(row.wrong_count),
    unansweredCount: Number(row.unanswered_count),
    score: Number(row.score),
    maxScore: Number(row.max_score),
    percentage: Number(row.percentage),
    passed: Boolean(row.passed),
    passPercentage: Number(row.pass_percentage),
    marksPerQuestion: Number(row.marks_per_question),
    negativeMarks: Number(row.negative_marks),
    published: Boolean(row.published),
    publishedAt: row.published_at ? toIso(row.published_at) : null,
    showResultToStudent: Boolean(row.show_result_to_student),
    submittedAt: toIso(row.submitted_at),
    details: parseJson<ScoredQuestionDetail[]>(row.details_json),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at)
  };
}

export interface IResultRepository {
  insertIfNotExists(input: Omit<ResultRecord, 'createdAt' | 'updatedAt'>): Promise<boolean>;
  findByAttemptId(attemptId: string): Promise<ResultRecord | null>;
  listVisibleForStudent(studentId: string): Promise<ResultRecord[]>;
  listByExam(params: {
    examId: string;
    page: number;
    pageSize: number;
    search?: string;
  }): Promise<{ items: ResultRecord[]; total: number }>;
  listAllByExam(examId: string): Promise<ResultRecord[]>;
  listAll(): Promise<ResultRecord[]>;
  publishByExam(examId: string, showResultToStudent?: boolean): Promise<number>;
  updateScore(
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
  ): Promise<void>;
  createRegradeAudit(audit: Omit<RegradeAuditRecord, 'createdAt'>): Promise<void>;
  getSyncCursor(key: string): Promise<string | null>;
  setSyncCursor(key: string, value: string): Promise<void>;
}

export class KnexResultRepository implements IResultRepository {
  constructor(private readonly db: Knex) {}

  async insertIfNotExists(input: Omit<ResultRecord, 'createdAt' | 'updatedAt'>): Promise<boolean> {
    const existing = await this.db('results').where({ attempt_id: input.attemptId }).first('id');
    if (existing) return false;

    const now = new Date();
    try {
      await this.db('results').insert({
        id: input.id,
        attempt_id: input.attemptId,
        exam_id: input.examId,
        exam_title: input.examTitle,
        student_id: input.studentId,
        student_name: input.studentName,
        student_email: input.studentEmail,
        total_questions: input.totalQuestions,
        attempted_count: input.attemptedCount,
        correct_count: input.correctCount,
        wrong_count: input.wrongCount,
        unanswered_count: input.unansweredCount,
        score: input.score,
        max_score: input.maxScore,
        percentage: input.percentage,
        passed: input.passed,
        pass_percentage: input.passPercentage,
        marks_per_question: input.marksPerQuestion,
        negative_marks: input.negativeMarks,
        published: input.published,
        published_at: input.publishedAt ? new Date(input.publishedAt) : null,
        show_result_to_student: input.showResultToStudent,
        submitted_at: new Date(input.submittedAt),
        details_json: JSON.stringify(input.details),
        created_at: now,
        updated_at: now
      });
      return true;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'ER_DUP_ENTRY') return false;
      throw err;
    }
  }

  async findByAttemptId(attemptId: string): Promise<ResultRecord | null> {
    const row = await this.db<ResultRow>('results').where({ attempt_id: attemptId }).first();
    return row ? mapRow(row) : null;
  }

  async listVisibleForStudent(studentId: string): Promise<ResultRecord[]> {
    const rows = await this.db<ResultRow>('results')
      .where({ student_id: studentId, published: true, show_result_to_student: true })
      .orderBy('submitted_at', 'desc');
    return rows.map(mapRow);
  }

  async listByExam(params: {
    examId: string;
    page: number;
    pageSize: number;
    search?: string;
  }): Promise<{ items: ResultRecord[]; total: number }> {
    const buildQuery = () => {
      const q = this.db<ResultRow>('results').where({ exam_id: params.examId });
      if (params.search && params.search.trim()) {
        const like = `%${params.search.trim()}%`;
        q.where((b) => b.where('student_name', 'like', like).orWhere('student_email', 'like', like));
      }
      return q;
    };

    const countRes = await buildQuery().count<{ count: string | number }[]>('* as count');
    const total = Number(countRes[0]?.count || 0);
    const rows = await buildQuery()
      .orderBy('score', 'desc')
      .orderBy('submitted_at', 'asc')
      .limit(params.pageSize)
      .offset((params.page - 1) * params.pageSize);
    return { items: rows.map(mapRow), total };
  }

  async listAllByExam(examId: string): Promise<ResultRecord[]> {
    const rows = await this.db<ResultRow>('results')
      .where({ exam_id: examId })
      .orderBy('score', 'desc')
      .orderBy('submitted_at', 'asc');
    return rows.map(mapRow);
  }

  async listAll(): Promise<ResultRecord[]> {
    const rows = await this.db<ResultRow>('results')
      .orderBy('exam_id', 'asc')
      .orderBy('score', 'desc');
    return rows.map(mapRow);
  }

  async publishByExam(examId: string, showResultToStudent?: boolean): Promise<number> {
    const now = new Date();
    const patch: Record<string, unknown> = {
      published: true,
      published_at: now,
      updated_at: now
    };
    if (typeof showResultToStudent === 'boolean') {
      patch.show_result_to_student = showResultToStudent;
    }
    const affected = await this.db('results').where({ exam_id: examId }).update(patch);
    return Number(affected);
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
  ): Promise<void> {
    await this.db('results').where({ id }).update({
      attempted_count: patch.attemptedCount,
      correct_count: patch.correctCount,
      wrong_count: patch.wrongCount,
      unanswered_count: patch.unansweredCount,
      score: patch.score,
      max_score: patch.maxScore,
      percentage: patch.percentage,
      passed: patch.passed,
      details_json: JSON.stringify(patch.details),
      updated_at: new Date()
    });
  }

  async createRegradeAudit(audit: Omit<RegradeAuditRecord, 'createdAt'>): Promise<void> {
    await this.db('regrade_audits').insert({
      id: audit.id,
      exam_id: audit.examId,
      triggered_by: audit.triggeredBy,
      affected_attempts: audit.affectedAttempts,
      changed_scores: audit.changedScores,
      details_json: JSON.stringify(audit.details),
      created_at: new Date()
    });
  }

  async getSyncCursor(key: string): Promise<string | null> {
    const row = await this.db<{ key_name: string; value_text: string }>('sync_state').where({ key_name: key }).first();
    return row ? row.value_text : null;
  }

  async setSyncCursor(key: string, value: string): Promise<void> {
    const now = new Date();
    await this.db('sync_state')
      .insert({ key_name: key, value_text: value, updated_at: now })
      .onConflict('key_name')
      .merge({ value_text: value, updated_at: now });
  }
}
