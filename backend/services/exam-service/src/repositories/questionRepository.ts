import crypto from 'crypto';
import { Knex } from 'knex';

export type QuestionDifficulty = 'EASY' | 'MEDIUM' | 'HARD';
export type QuestionType = 'SINGLE' | 'MULTIPLE';

export interface QuestionOption {
  key: 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
  text: string;
}

export interface QuestionRecord {
  id: string;
  subject: string;
  topic: string;
  difficulty: QuestionDifficulty;
  type: QuestionType;
  text: string;
  options: QuestionOption[];
  correct: string[];
  explanation: string;
  version: number;
  fingerprint: string;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface QuestionInput {
  subject: string;
  topic: string;
  difficulty: QuestionDifficulty;
  type: QuestionType;
  text: string;
  options: QuestionOption[];
  correct: string[];
  explanation: string;
}

export interface ListQuestionsParams {
  page: number;
  pageSize: number;
  search?: string;
  subject?: string;
  topic?: string;
  difficulty?: QuestionDifficulty;
}

interface QuestionRow {
  id: string;
  subject: string;
  topic: string;
  difficulty: QuestionDifficulty;
  type: QuestionType;
  text: string;
  options_json: string | QuestionOption[];
  correct_json: string | string[];
  explanation: string;
  version: number;
  fingerprint: string;
  deleted_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export function computeQuestionFingerprint(subject: string, topic: string, text: string): string {
  const norm = `${subject.trim().toLowerCase()}|${topic.trim().toLowerCase()}|${text
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')}`;
  return crypto.createHash('sha256').update(norm).digest('hex');
}

function parseJson<T>(val: string | T): T {
  return typeof val === 'string' ? (JSON.parse(val) as T) : val;
}

function toIso(val: Date | string): string {
  return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
}

function mapRow(row: QuestionRow): QuestionRecord {
  return {
    id: row.id,
    subject: row.subject,
    topic: row.topic,
    difficulty: row.difficulty,
    type: row.type,
    text: row.text,
    options: parseJson<QuestionOption[]>(row.options_json),
    correct: parseJson<string[]>(row.correct_json),
    explanation: row.explanation,
    version: Number(row.version),
    fingerprint: row.fingerprint,
    deletedAt: row.deleted_at ? toIso(row.deleted_at) : null,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at)
  };
}

export interface IQuestionRepository {
  list(params: ListQuestionsParams): Promise<{ items: QuestionRecord[]; total: number }>;
  listAllActive(): Promise<QuestionRecord[]>;
  findById(id: string, includeDeleted?: boolean): Promise<QuestionRecord | null>;
  findByIds(ids: string[], includeDeleted?: boolean): Promise<QuestionRecord[]>;
  findActiveFingerprints(fingerprints: string[]): Promise<Set<string>>;
  create(input: QuestionInput & { id: string; fingerprint: string }): Promise<QuestionRecord>;
  bulkCreateInTransaction(
    items: (QuestionInput & { id: string; fingerprint: string })[]
  ): Promise<number>;
  update(id: string, input: QuestionInput & { fingerprint: string }): Promise<QuestionRecord | null>;
  softDelete(id: string): Promise<boolean>;
}

export class KnexQuestionRepository implements IQuestionRepository {
  constructor(private readonly db: Knex) {}

  async list(params: ListQuestionsParams): Promise<{ items: QuestionRecord[]; total: number }> {
    const buildQuery = () => {
      const q = this.db<QuestionRow>('questions').whereNull('deleted_at');
      if (params.search && params.search.trim()) {
        const like = `%${params.search.trim()}%`;
        q.where((b) => {
          b.where('text', 'like', like)
            .orWhere('subject', 'like', like)
            .orWhere('topic', 'like', like);
        });
      }
      if (params.subject) q.where('subject', params.subject);
      if (params.topic) q.where('topic', params.topic);
      if (params.difficulty) q.where('difficulty', params.difficulty);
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

  async listAllActive(): Promise<QuestionRecord[]> {
    const rows = await this.db<QuestionRow>('questions')
      .whereNull('deleted_at')
      .orderBy('subject', 'asc')
      .orderBy('topic', 'asc');
    return rows.map(mapRow);
  }

  async findById(id: string, includeDeleted = false): Promise<QuestionRecord | null> {
    const q = this.db<QuestionRow>('questions').where({ id });
    if (!includeDeleted) q.whereNull('deleted_at');
    const row = await q.first();
    return row ? mapRow(row) : null;
  }

  async findByIds(ids: string[], includeDeleted = false): Promise<QuestionRecord[]> {
    if (ids.length === 0) return [];
    const q = this.db<QuestionRow>('questions').whereIn('id', ids);
    if (!includeDeleted) q.whereNull('deleted_at');
    const rows = await q;
    return rows.map(mapRow);
  }

  async findActiveFingerprints(fingerprints: string[]): Promise<Set<string>> {
    if (fingerprints.length === 0) return new Set();
    const rows = await this.db<QuestionRow>('questions')
      .select('fingerprint')
      .whereNull('deleted_at')
      .whereIn('fingerprint', fingerprints);
    return new Set(rows.map((r) => r.fingerprint));
  }

  async create(input: QuestionInput & { id: string; fingerprint: string }): Promise<QuestionRecord> {
    const now = new Date();
    await this.db('questions').insert({
      id: input.id,
      subject: input.subject,
      topic: input.topic,
      difficulty: input.difficulty,
      type: input.type,
      text: input.text,
      options_json: JSON.stringify(input.options),
      correct_json: JSON.stringify(input.correct),
      explanation: input.explanation,
      version: 1,
      fingerprint: input.fingerprint,
      deleted_at: null,
      created_at: now,
      updated_at: now
    });
    const created = await this.findById(input.id);
    if (!created) throw new Error('Failed to load created question');
    return created;
  }

  async bulkCreateInTransaction(
    items: (QuestionInput & { id: string; fingerprint: string })[]
  ): Promise<number> {
    if (items.length === 0) return 0;
    const now = new Date();
    await this.db.transaction(async (trx) => {
      const rows = items.map((item) => ({
        id: item.id,
        subject: item.subject,
        topic: item.topic,
        difficulty: item.difficulty,
        type: item.type,
        text: item.text,
        options_json: JSON.stringify(item.options),
        correct_json: JSON.stringify(item.correct),
        explanation: item.explanation,
        version: 1,
        fingerprint: item.fingerprint,
        deleted_at: null,
        created_at: now,
        updated_at: now
      }));
      await trx('questions').insert(rows);
    });
    return items.length;
  }

  async update(
    id: string,
    input: QuestionInput & { fingerprint: string }
  ): Promise<QuestionRecord | null> {
    const existing = await this.findById(id, false);
    if (!existing) return null;
    await this.db('questions')
      .where({ id })
      .whereNull('deleted_at')
      .update({
        subject: input.subject,
        topic: input.topic,
        difficulty: input.difficulty,
        type: input.type,
        text: input.text,
        options_json: JSON.stringify(input.options),
        correct_json: JSON.stringify(input.correct),
        explanation: input.explanation,
        fingerprint: input.fingerprint,
        version: existing.version + 1,
        updated_at: new Date()
      });
    return this.findById(id, false);
  }

  async softDelete(id: string): Promise<boolean> {
    const affected = await this.db('questions')
      .where({ id })
      .whereNull('deleted_at')
      .update({ deleted_at: new Date(), updated_at: new Date() });
    return affected > 0;
  }
}
