import crypto from 'crypto';
import { parse } from 'csv-parse/sync';
import { AppError } from '../middleware/errorHandler';
import {
  computeQuestionFingerprint,
  IQuestionRepository,
  QuestionInput,
  QuestionOption
} from '../repositories/questionRepository';
import { questionPayloadSchema } from './questionService';
import { IS3Uploader } from './s3Service';

export interface ImportResult {
  valid: number;
  invalid: number;
  duplicates: number;
  errors: { row: number; message: string }[];
}

const OPTION_KEYS: ('A' | 'B' | 'C' | 'D' | 'E' | 'F')[] = ['A', 'B', 'C', 'D', 'E', 'F'];

function parseCsvRows(buffer: Buffer): { rowNum: number; payload: unknown }[] {
  let records: Record<string, string>[];
  try {
    records = parse(buffer.toString('utf8'), {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      bom: true
    });
  } catch {
    throw new AppError(400, 'INVALID_CSV', 'Failed to parse CSV file');
  }

  return records.map((rec, idx) => {
    const options: QuestionOption[] = [];
    for (const key of OPTION_KEYS) {
      const val = (rec[`option${key}`] || '').trim();
      if (val.length > 0) {
        options.push({ key, text: val });
      }
    }
    const correctRaw = (rec.correct || '').trim();
    const correct = correctRaw
      ? correctRaw
          .split('|')
          .map((c) => c.trim().toUpperCase())
          .filter(Boolean)
      : [];

    return {
      rowNum: idx + 2,
      payload: {
        subject: rec.subject || '',
        topic: rec.topic || '',
        difficulty: (rec.difficulty || '').toUpperCase(),
        type: (rec.type || '').toUpperCase(),
        text: rec.text || '',
        options,
        correct,
        explanation: rec.explanation || ''
      }
    };
  });
}

function parseJsonRows(buffer: Buffer): { rowNum: number; payload: unknown }[] {
  let data: unknown;
  try {
    data = JSON.parse(buffer.toString('utf8'));
  } catch {
    throw new AppError(400, 'INVALID_JSON', 'Failed to parse JSON file');
  }
  if (!Array.isArray(data)) {
    throw new AppError(400, 'INVALID_JSON', 'JSON question import must be an array');
  }
  return data.map((item, idx) => ({ rowNum: idx + 1, payload: item }));
}

export class QuestionImportService {
  constructor(
    private readonly questionRepo: IQuestionRepository,
    private readonly s3Uploader: IS3Uploader
  ) {}

  async importFile(
    file: { originalname: string; buffer: Buffer; mimetype: string },
    dryRun: boolean
  ): Promise<ImportResult> {
    const lowerName = file.originalname.toLowerCase();
    const isJson = lowerName.endsWith('.json') || file.mimetype.includes('json');
    const isCsv = lowerName.endsWith('.csv') || file.mimetype.includes('csv') || file.mimetype === 'text/plain';

    if (!isJson && !isCsv) {
      throw new AppError(400, 'UNSUPPORTED_FILE_TYPE', 'Only .json and .csv files are supported');
    }

    const rawRows = isJson ? parseJsonRows(file.buffer) : parseCsvRows(file.buffer);
    const errors: { row: number; message: string }[] = [];
    const candidates: { rowNum: number; data: QuestionInput; fingerprint: string }[] = [];
    const seenFingerprints = new Set<string>();
    let invalid = 0;
    let duplicates = 0;

    for (const entry of rawRows) {
      const parsed = questionPayloadSchema.safeParse(entry.payload);
      if (!parsed.success) {
        invalid++;
        errors.push({
          row: entry.rowNum,
          message: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
        });
        continue;
      }

      const fp = computeQuestionFingerprint(parsed.data.subject, parsed.data.topic, parsed.data.text);
      if (seenFingerprints.has(fp)) {
        duplicates++;
        errors.push({ row: entry.rowNum, message: 'Duplicate question within uploaded file' });
        continue;
      }
      seenFingerprints.add(fp);
      candidates.push({
        rowNum: entry.rowNum,
        data: { ...parsed.data, correct: [...parsed.data.correct].sort() },
        fingerprint: fp
      });
    }

    const existingFingerprints = await this.questionRepo.findActiveFingerprints(
      candidates.map((c) => c.fingerprint)
    );

    const toInsert: (QuestionInput & { id: string; fingerprint: string })[] = [];
    for (const c of candidates) {
      if (existingFingerprints.has(c.fingerprint)) {
        duplicates++;
        errors.push({ row: c.rowNum, message: 'Question already exists in question bank' });
      } else {
        toInsert.push({
          id: crypto.randomUUID(),
          ...c.data,
          fingerprint: c.fingerprint
        });
      }
    }

    if (!dryRun && toInsert.length > 0) {
      await this.questionRepo.bulkCreateInTransaction(toInsert);
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
      await this.s3Uploader.uploadIfConfigured(
        `imports/questions/${timestamp}-${safeName}`,
        file.buffer,
        isJson ? 'application/json' : 'text/csv'
      );
    }

    return {
      valid: toInsert.length,
      invalid,
      duplicates,
      errors
    };
  }
}
