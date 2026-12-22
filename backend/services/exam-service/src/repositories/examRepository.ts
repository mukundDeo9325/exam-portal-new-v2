import { Knex } from 'knex';

export type ExamStatus = 'DRAFT' | 'PUBLISHED' | 'CLOSED';

export interface ExamRecord {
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
  status: ExamStatus;
  showResultToStudent: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ExamInput {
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
}

interface ExamRow {
  id: string;
  title: string;
  instructions: string;
  duration_minutes: number;
  starts_at: Date | string;
  ends_at: Date | string;
  marks_per_question: string | number;
  negative_marks: string | number;
  pass_percentage: string | number;
  shuffle_questions: number | boolean;
  shuffle_options: number | boolean;
  status: ExamStatus;
  show_result_to_student: number | boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

function toIso(val: Date | string): string {
  return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
}

function mapRow(row: ExamRow): ExamRecord {
  return {
    id: row.id,
    title: row.title,
    instructions: row.instructions,
    durationMinutes: Number(row.duration_minutes),
    startsAt: toIso(row.starts_at),
    endsAt: toIso(row.ends_at),
    marksPerQuestion: Number(row.marks_per_question),
    negativeMarks: Number(row.negative_marks),
    passPercentage: Number(row.pass_percentage),
    shuffleQuestions: Boolean(row.shuffle_questions),
    shuffleOptions: Boolean(row.shuffle_options),
    status: row.status,
    showResultToStudent: Boolean(row.show_result_to_student),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at)
  };
}

export interface IExamRepository {
  list(params: {
    page: number;
    pageSize: number;
    search?: string;
    status?: ExamStatus;
  }): Promise<{ items: ExamRecord[]; total: number }>;
  listForStudent(studentId: string): Promise<ExamRecord[]>;
  findById(id: string): Promise<ExamRecord | null>;
  create(input: ExamInput & { id: string }): Promise<ExamRecord>;
  update(id: string, input: Partial<ExamInput & { status: ExamStatus }>): Promise<ExamRecord | null>;
  delete(id: string): Promise<boolean>;
  getQuestionIds(examId: string): Promise<string[]>;
  setQuestionIds(examId: string, questionIds: string[]): Promise<void>;
  getAssignedStudentIds(examId: string): Promise<string[]>;
  setAssignedStudentIds(examId: string, studentIds: string[]): Promise<void>;
  isStudentAssigned(examId: string, studentId: string): Promise<boolean>;
}

export class KnexExamRepository implements IExamRepository {
  constructor(private readonly db: Knex) {}

  async list(params: {
    page: number;
    pageSize: number;
    search?: string;
    status?: ExamStatus;
  }): Promise<{ items: ExamRecord[]; total: number }> {
    const buildQuery = () => {
      const q = this.db<ExamRow>('exams');
      if (params.search && params.search.trim()) {
        q.where('title', 'like', `%${params.search.trim()}%`);
      }
      if (params.status) q.where('status', params.status);
      return q;
    };

    const countRes = await buildQuery().count<{ count: string | number }[]>('* as count');
    const total = Number(countRes[0]?.count || 0);
    const rows = await buildQuery()
      .orderBy('created_at', 'desc')
      .limit(params.pageSize)
      .offset((params.page - 1) * params.pageSize);
    return { items: rows.map(mapRow), total };
  }

  async listForStudent(studentId: string): Promise<ExamRecord[]> {
    const rows = await this.db<ExamRow>('exams as e')
      .join('exam_assignments as ea', 'e.id', 'ea.exam_id')
      .where('ea.student_id', studentId)
      .whereIn('e.status', ['PUBLISHED', 'CLOSED'])
      .select('e.*')
      .orderBy('e.starts_at', 'desc');
    return rows.map(mapRow);
  }

  async findById(id: string): Promise<ExamRecord | null> {
    const row = await this.db<ExamRow>('exams').where({ id }).first();
    return row ? mapRow(row) : null;
  }

  async create(input: ExamInput & { id: string }): Promise<ExamRecord> {
    const now = new Date();
    await this.db('exams').insert({
      id: input.id,
      title: input.title,
      instructions: input.instructions,
      duration_minutes: input.durationMinutes,
      starts_at: new Date(input.startsAt),
      ends_at: new Date(input.endsAt),
      marks_per_question: input.marksPerQuestion,
      negative_marks: input.negativeMarks,
      pass_percentage: input.passPercentage,
      shuffle_questions: input.shuffleQuestions,
      shuffle_options: input.shuffleOptions,
      status: 'DRAFT',
      show_result_to_student: input.showResultToStudent,
      created_at: now,
      updated_at: now
    });
    const created = await this.findById(input.id);
    if (!created) throw new Error('Failed to load created exam');
    return created;
  }

  async update(
    id: string,
    input: Partial<ExamInput & { status: ExamStatus }>
  ): Promise<ExamRecord | null> {
    const patch: Record<string, unknown> = { updated_at: new Date() };
    if (input.title !== undefined) patch.title = input.title;
    if (input.instructions !== undefined) patch.instructions = input.instructions;
    if (input.durationMinutes !== undefined) patch.duration_minutes = input.durationMinutes;
    if (input.startsAt !== undefined) patch.starts_at = new Date(input.startsAt);
    if (input.endsAt !== undefined) patch.ends_at = new Date(input.endsAt);
    if (input.marksPerQuestion !== undefined) patch.marks_per_question = input.marksPerQuestion;
    if (input.negativeMarks !== undefined) patch.negative_marks = input.negativeMarks;
    if (input.passPercentage !== undefined) patch.pass_percentage = input.passPercentage;
    if (input.shuffleQuestions !== undefined) patch.shuffle_questions = input.shuffleQuestions;
    if (input.shuffleOptions !== undefined) patch.shuffle_options = input.shuffleOptions;
    if (input.showResultToStudent !== undefined) {
      patch.show_result_to_student = input.showResultToStudent;
    }
    if (input.status !== undefined) patch.status = input.status;

    const affected = await this.db('exams').where({ id }).update(patch);
    if (affected === 0) return null;
    return this.findById(id);
  }

  async delete(id: string): Promise<boolean> {
    const affected = await this.db('exams').where({ id }).delete();
    return affected > 0;
  }

  async getQuestionIds(examId: string): Promise<string[]> {
    const rows = await this.db('exam_questions')
      .where({ exam_id: examId })
      .orderBy('position', 'asc')
      .select<{ question_id: string }[]>('question_id');
    return rows.map((r) => r.question_id);
  }

  async setQuestionIds(examId: string, questionIds: string[]): Promise<void> {
    await this.db.transaction(async (trx) => {
      await trx('exam_questions').where({ exam_id: examId }).delete();
      if (questionIds.length > 0) {
        await trx('exam_questions').insert(
          questionIds.map((questionId, idx) => ({
            exam_id: examId,
            question_id: questionId,
            position: idx + 1
          }))
        );
      }
    });
  }

  async getAssignedStudentIds(examId: string): Promise<string[]> {
    const rows = await this.db('exam_assignments')
      .where({ exam_id: examId })
      .select<{ student_id: string }[]>('student_id');
    return rows.map((r) => r.student_id);
  }

  async setAssignedStudentIds(examId: string, studentIds: string[]): Promise<void> {
    const unique = Array.from(new Set(studentIds));
    await this.db.transaction(async (trx) => {
      await trx('exam_assignments').where({ exam_id: examId }).delete();
      if (unique.length > 0) {
        const now = new Date();
        await trx('exam_assignments').insert(
          unique.map((studentId) => ({
            exam_id: examId,
            student_id: studentId,
            assigned_at: now
          }))
        );
      }
    });
  }

  async isStudentAssigned(examId: string, studentId: string): Promise<boolean> {
    const row = await this.db('exam_assignments')
      .where({ exam_id: examId, student_id: studentId })
      .first();
    return Boolean(row);
  }
}
