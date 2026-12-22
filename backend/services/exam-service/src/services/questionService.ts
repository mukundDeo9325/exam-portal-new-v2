import crypto from 'crypto';
import { stringify } from 'csv-stringify/sync';
import { z } from 'zod';
import { AppError } from '../middleware/errorHandler';
import {
  computeQuestionFingerprint,
  IQuestionRepository,
  ListQuestionsParams,
  QuestionRecord
} from '../repositories/questionRepository';

const optionKeyEnum = z.enum(['A', 'B', 'C', 'D', 'E', 'F']);

export const questionPayloadSchema = z
  .object({
    subject: z.string().trim().min(1).max(120),
    topic: z.string().trim().min(1).max(120),
    difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']),
    type: z.enum(['SINGLE', 'MULTIPLE']),
    text: z.string().trim().min(1).max(5000),
    options: z
      .array(
        z.object({
          key: optionKeyEnum,
          text: z.string().trim().min(1).max(1000)
        })
      )
      .min(2)
      .max(6),
    correct: z.array(optionKeyEnum).min(1),
    explanation: z.string().trim().max(5000).default('')
  })
  .superRefine((val, ctx) => {
    const keys = val.options.map((o) => o.key);
    const uniqueKeys = new Set(keys);
    if (uniqueKeys.size !== keys.length) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['options'], message: 'Option keys must be unique' });
    }
    const uniqueCorrect = new Set(val.correct);
    if (uniqueCorrect.size !== val.correct.length) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['correct'], message: 'Correct keys must be unique' });
    }
    for (const c of val.correct) {
      if (!uniqueKeys.has(c)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['correct'],
          message: `Correct key "${c}" does not match any option`
        });
      }
    }
    if (val.type === 'SINGLE' && val.correct.length !== 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['correct'],
        message: 'SINGLE type question must have exactly 1 correct answer'
      });
    }
    if (val.type === 'MULTIPLE' && val.correct.length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['correct'],
        message: 'MULTIPLE type question must have at least 2 correct answers'
      });
    }
  });

export type ValidatedQuestionInput = z.infer<typeof questionPayloadSchema>;

function sanitizeCsvCell(value: string): string {
  if (/^[=+\-@\t\r]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

export class QuestionService {
  constructor(private readonly questionRepo: IQuestionRepository) {}

  async list(params: ListQuestionsParams) {
    const { items, total } = await this.questionRepo.list(params);
    return {
      data: items,
      meta: { page: params.page, pageSize: params.pageSize, total }
    };
  }

  async getById(id: string): Promise<QuestionRecord> {
    const q = await this.questionRepo.findById(id, false);
    if (!q) throw new AppError(404, 'QUESTION_NOT_FOUND', 'Question not found');
    return q;
  }

  async create(raw: unknown): Promise<QuestionRecord> {
    const parsed = questionPayloadSchema.parse(raw);
    const fingerprint = computeQuestionFingerprint(parsed.subject, parsed.topic, parsed.text);
    return this.questionRepo.create({
      id: crypto.randomUUID(),
      ...parsed,
      correct: [...parsed.correct].sort(),
      fingerprint
    });
  }

  async update(id: string, raw: unknown): Promise<QuestionRecord> {
    const parsed = questionPayloadSchema.parse(raw);
    const fingerprint = computeQuestionFingerprint(parsed.subject, parsed.topic, parsed.text);
    const updated = await this.questionRepo.update(id, {
      ...parsed,
      correct: [...parsed.correct].sort(),
      fingerprint
    });
    if (!updated) throw new AppError(404, 'QUESTION_NOT_FOUND', 'Question not found');
    return updated;
  }

  async remove(id: string): Promise<void> {
    const deleted = await this.questionRepo.softDelete(id);
    if (!deleted) throw new AppError(404, 'QUESTION_NOT_FOUND', 'Question not found');
  }

  async exportQuestions(format: 'json' | 'csv'): Promise<{ contentType: string; filename: string; body: string }> {
    const questions = await this.questionRepo.listAllActive();
    if (format === 'json') {
      const payload = questions.map((q) => ({
        subject: q.subject,
        topic: q.topic,
        difficulty: q.difficulty,
        type: q.type,
        text: q.text,
        options: q.options,
        correct: q.correct,
        explanation: q.explanation
      }));
      return {
        contentType: 'application/json; charset=utf-8',
        filename: 'questions-export.json',
        body: JSON.stringify(payload, null, 2)
      };
    }

    const rows = questions.map((q) => {
      const optMap = new Map(q.options.map((o) => [o.key, o.text]));
      return {
        subject: sanitizeCsvCell(q.subject),
        topic: sanitizeCsvCell(q.topic),
        difficulty: q.difficulty,
        type: q.type,
        text: sanitizeCsvCell(q.text),
        optionA: sanitizeCsvCell(optMap.get('A') || ''),
        optionB: sanitizeCsvCell(optMap.get('B') || ''),
        optionC: sanitizeCsvCell(optMap.get('C') || ''),
        optionD: sanitizeCsvCell(optMap.get('D') || ''),
        optionE: sanitizeCsvCell(optMap.get('E') || ''),
        optionF: sanitizeCsvCell(optMap.get('F') || ''),
        correct: q.correct.join('|'),
        explanation: sanitizeCsvCell(q.explanation)
      };
    });

    const csv = stringify(rows, {
      header: true,
      columns: [
        'subject',
        'topic',
        'difficulty',
        'type',
        'text',
        'optionA',
        'optionB',
        'optionC',
        'optionD',
        'optionE',
        'optionF',
        'correct',
        'explanation'
      ]
    });

    return {
      contentType: 'text/csv; charset=utf-8',
      filename: 'questions-export.csv',
      body: csv
    };
  }

  async getInternalQuestions(ids: string[]): Promise<QuestionRecord[]> {
    const unique = Array.from(new Set(ids.filter(Boolean)));
    return this.questionRepo.findByIds(unique, true);
  }
}
