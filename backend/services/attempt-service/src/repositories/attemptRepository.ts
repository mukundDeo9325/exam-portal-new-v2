import { Knex } from 'knex';

export type AttemptStatus = 'IN_PROGRESS' | 'SUBMITTED' | 'AUTO_SUBMITTED';

export interface SnapshotOption {
  key: string;
  text: string;
}

export interface SnapshotQuestion {
  id: string;
  text: string;
  type: 'SINGLE' | 'MULTIPLE';
  options: SnapshotOption[];
  correct: string[];
  explanation: string;
  version: number;
}

export interface PaperSnapshot {
  exam: {
    id: string;
    title: string;
    instructions: string;
    durationMinutes: number;
    startsAt: string;
    endsAt: string;
    marksPerQuestion: number;
    negativeMarks: number;
    passPercentage: number;
    shuffleQuestions: boolean;
    shuffleOptions: boolean;
    showResultToStudent: boolean;
  };
  student: {
    id: string;
    name: string;
    email: string;
  };
  questions: SnapshotQuestion[];
}

export interface AttemptAnswerRecord {
  attemptId: string;
  questionId: string;
  selected: string[];
  markedForReview: boolean;
  seq: number;
  updatedAt: string;
}

export interface AttemptRecord {
  id: string;
  examId: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  examTitle: string;
  status: AttemptStatus;
  startedAt: string;
  deadlineAt: string;
  submittedAt: string | null;
  paperSnapshot: PaperSnapshot;
  createdAt: string;
  updatedAt: string;
}

interface AttemptRow {
  id: string;
  exam_id: string;
  student_id: string;
  student_name: string;
  student_email: string;
  exam_title: string;
  status: AttemptStatus;
  started_at: Date | string;
  deadline_at: Date | string;
  submitted_at: Date | string | null;
  paper_snapshot: string | PaperSnapshot;
  created_at: Date | string;
  updated_at: Date | string;
}

interface AnswerRow {
  attempt_id: string;
  question_id: string;
  selected_json: string | string[];
  marked_for_review: number | boolean;
  seq: number | string;
  updated_at: Date | string;
}

function toIso(val: Date | string): string {
  return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
}

function parseJson<T>(val: string | T): T {
  return typeof val === 'string' ? (JSON.parse(val) as T) : val;
}

function mapAttempt(row: AttemptRow): AttemptRecord {
  return {
    id: row.id,
    examId: row.exam_id,
    studentId: row.student_id,
    studentName: row.student_name,
    studentEmail: row.student_email,
    examTitle: row.exam_title,
    status: row.status,
    startedAt: toIso(row.started_at),
    deadlineAt: toIso(row.deadline_at),
    submittedAt: row.submitted_at ? toIso(row.submitted_at) : null,
    paperSnapshot: parseJson<PaperSnapshot>(row.paper_snapshot),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at)
  };
}

function mapAnswer(row: AnswerRow): AttemptAnswerRecord {
  return {
    attemptId: row.attempt_id,
    questionId: row.question_id,
    selected: parseJson<string[]>(row.selected_json),
    markedForReview: Boolean(row.marked_for_review),
    seq: Number(row.seq),
    updatedAt: toIso(row.updated_at)
  };
}

export interface IAttemptRepository {
  findById(id: string): Promise<AttemptRecord | null>;
  findByExamAndStudent(examId: string, studentId: string): Promise<AttemptRecord | null>;
  listByStudent(studentId: string): Promise<AttemptRecord[]>;
  listByExam(params: {
    examId: string;
    page: number;
    pageSize: number;
    search?: string;
  }): Promise<{ items: AttemptRecord[]; total: number }>;
  countByExam(examId: string): Promise<number>;
  create(input: Omit<AttemptRecord, 'createdAt' | 'updatedAt'>): Promise<AttemptRecord>;
  markSubmitted(id: string, status: 'SUBMITTED' | 'AUTO_SUBMITTED', submittedAt: Date): Promise<AttemptRecord | null>;
  autoSubmitExpired(now: Date): Promise<number>;
  getAnswers(attemptId: string): Promise<AttemptAnswerRecord[]>;
  getAnswersForAttempts(attemptIds: string[]): Promise<Map<string, AttemptAnswerRecord[]>>;
  upsertAnswerIfNewer(input: {
    attemptId: string;
    questionId: string;
    selected: string[];
    markedForReview: boolean;
    seq: number;
  }): Promise<{ saved: boolean; answer: AttemptAnswerRecord }>;
  listSubmittedSince(since: Date | null): Promise<AttemptRecord[]>;
}

export class KnexAttemptRepository implements IAttemptRepository {
  constructor(private readonly db: Knex) {}

  async findById(id: string): Promise<AttemptRecord | null> {
    const row = await this.db<AttemptRow>('attempts').where({ id }).first();
    return row ? mapAttempt(row) : null;
  }

  async findByExamAndStudent(examId: string, studentId: string): Promise<AttemptRecord | null> {
    const row = await this.db<AttemptRow>('attempts')
      .where({ exam_id: examId, student_id: studentId })
      .first();
    return row ? mapAttempt(row) : null;
  }

  async listByStudent(studentId: string): Promise<AttemptRecord[]> {
    const rows = await this.db<AttemptRow>('attempts')
      .where({ student_id: studentId })
      .orderBy('started_at', 'desc');
    return rows.map(mapAttempt);
  }

  async listByExam(params: {
    examId: string;
    page: number;
    pageSize: number;
    search?: string;
  }): Promise<{ items: AttemptRecord[]; total: number }> {
    const buildQuery = () => {
      const q = this.db<AttemptRow>('attempts').where({ exam_id: params.examId });
      if (params.search && params.search.trim()) {
        const like = `%${params.search.trim()}%`;
        q.where((b) => b.where('student_name', 'like', like).orWhere('student_email', 'like', like));
      }
      return q;
    };
    const countRes = await buildQuery().count<{ count: string | number }[]>('* as count');
    const total = Number(countRes[0]?.count || 0);
    const rows = await buildQuery()
      .orderBy('started_at', 'desc')
      .limit(params.pageSize)
      .offset((params.page - 1) * params.pageSize);
    return { items: rows.map(mapAttempt), total };
  }

  async countByExam(examId: string): Promise<number> {
    const res = await this.db('attempts')
      .where({ exam_id: examId })
      .count<{ count: string | number }[]>('* as count');
    return Number(res[0]?.count || 0);
  }

  async create(input: Omit<AttemptRecord, 'createdAt' | 'updatedAt'>): Promise<AttemptRecord> {
    const now = new Date();
    await this.db('attempts').insert({
      id: input.id,
      exam_id: input.examId,
      student_id: input.studentId,
      student_name: input.studentName,
      student_email: input.studentEmail,
      exam_title: input.examTitle,
      status: input.status,
      started_at: new Date(input.startedAt),
      deadline_at: new Date(input.deadlineAt),
      submitted_at: input.submittedAt ? new Date(input.submittedAt) : null,
      paper_snapshot: JSON.stringify(input.paperSnapshot),
      created_at: now,
      updated_at: now
    });
    const created = await this.findById(input.id);
    if (!created) throw new Error('Failed to retrieve created attempt');
    return created;
  }

  async markSubmitted(
    id: string,
    status: 'SUBMITTED' | 'AUTO_SUBMITTED',
    submittedAt: Date
  ): Promise<AttemptRecord | null> {
    await this.db('attempts')
      .where({ id, status: 'IN_PROGRESS' })
      .update({
        status,
        submitted_at: submittedAt,
        updated_at: new Date()
      });
    return this.findById(id);
  }

  async autoSubmitExpired(now: Date): Promise<number> {
    const affected = await this.db('attempts')
      .where({ status: 'IN_PROGRESS' })
      .andWhere('deadline_at', '<=', now)
      .update({
        status: 'AUTO_SUBMITTED',
        submitted_at: now,
        updated_at: now
      });
    return Number(affected);
  }

  async getAnswers(attemptId: string): Promise<AttemptAnswerRecord[]> {
    const rows = await this.db<AnswerRow>('attempt_answers').where({ attempt_id: attemptId });
    return rows.map(mapAnswer);
  }

  async getAnswersForAttempts(attemptIds: string[]): Promise<Map<string, AttemptAnswerRecord[]>> {
    const map = new Map<string, AttemptAnswerRecord[]>();
    if (attemptIds.length === 0) return map;
    const rows = await this.db<AnswerRow>('attempt_answers').whereIn('attempt_id', attemptIds);
    for (const row of rows) {
      const mapped = mapAnswer(row);
      const list = map.get(mapped.attemptId) || [];
      list.push(mapped);
      map.set(mapped.attemptId, list);
    }
    return map;
  }

  async upsertAnswerIfNewer(input: {
    attemptId: string;
    questionId: string;
    selected: string[];
    markedForReview: boolean;
    seq: number;
  }): Promise<{ saved: boolean; answer: AttemptAnswerRecord }> {
    const now = new Date();
    return this.db.transaction(async (trx) => {
      const existing = await trx<AnswerRow>('attempt_answers')
        .where({ attempt_id: input.attemptId, question_id: input.questionId })
        .forUpdate()
        .first();

      if (existing && Number(existing.seq) >= input.seq) {
        return { saved: false, answer: mapAnswer(existing) };
      }

      if (existing) {
        await trx('attempt_answers')
          .where({ attempt_id: input.attemptId, question_id: input.questionId })
          .update({
            selected_json: JSON.stringify(input.selected),
            marked_for_review: input.markedForReview,
            seq: input.seq,
            updated_at: now
          });
      } else {
        await trx('attempt_answers').insert({
          attempt_id: input.attemptId,
          question_id: input.questionId,
          selected_json: JSON.stringify(input.selected),
          marked_for_review: input.markedForReview,
          seq: input.seq,
          updated_at: now
        });
      }

      const fresh = await trx<AnswerRow>('attempt_answers')
        .where({ attempt_id: input.attemptId, question_id: input.questionId })
        .first();
      return { saved: true, answer: mapAnswer(fresh!) };
    });
  }

  async listSubmittedSince(since: Date | null): Promise<AttemptRecord[]> {
    const q = this.db<AttemptRow>('attempts')
      .whereIn('status', ['SUBMITTED', 'AUTO_SUBMITTED'])
      .whereNotNull('submitted_at');
    if (since) {
      q.andWhere('submitted_at', '>=', since);
    }
    const rows = await q.orderBy('submitted_at', 'asc').orderBy('id', 'asc');
    return rows.map(mapAttempt);
  }
}
