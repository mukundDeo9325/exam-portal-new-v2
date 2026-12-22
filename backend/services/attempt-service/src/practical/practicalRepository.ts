import { Knex } from 'knex';

export interface PracticalConfig {
  examId: string;
  enabled: boolean;
  questions: string[];
}

export interface UploadedFile {
  fileName: string;
  s3Key: string;
  s3VersionId: string | null;
  fileSize: number;
  uploadedAt: string;
}

export interface PracticalAssignment {
  attemptId: string;
  examId: string;
  questionNumber: number;
  questionText: string;
  upload: UploadedFile | null;
}

export interface IPracticalRepository {
  getConfig(examId: string): Promise<PracticalConfig | null>;
  saveConfig(config: PracticalConfig): Promise<void>;
  getAssignment(attemptId: string): Promise<PracticalAssignment | null>;
  /** Keeps the first assignment if two requests race. */
  createAssignment(assignment: Omit<PracticalAssignment, 'upload'>): Promise<void>;
  saveUpload(attemptId: string, upload: UploadedFile): Promise<void>;
  listAssignments(examId: string): Promise<PracticalAssignment[]>;
}

interface AssignmentRow {
  attempt_id: string;
  exam_id: string;
  question_number: number;
  question_text: string;
  file_name: string | null;
  s3_key: string | null;
  s3_version_id: string | null;
  file_size: number | string | null;
  uploaded_at: Date | string | null;
}

function mapAssignment(row: AssignmentRow): PracticalAssignment {
  return {
    attemptId: row.attempt_id,
    examId: row.exam_id,
    questionNumber: Number(row.question_number),
    questionText: row.question_text,
    upload: row.s3_key
      ? {
          fileName: row.file_name!,
          s3Key: row.s3_key,
          s3VersionId: row.s3_version_id,
          fileSize: Number(row.file_size),
          uploadedAt: new Date(row.uploaded_at!).toISOString()
        }
      : null
  };
}

export class KnexPracticalRepository implements IPracticalRepository {
  constructor(private readonly db: Knex) {}

  async getConfig(examId: string): Promise<PracticalConfig | null> {
    const row = await this.db('practical_configs').where({ exam_id: examId }).first();
    if (!row) return null;
    const questions =
      typeof row.questions_json === 'string' ? JSON.parse(row.questions_json) : row.questions_json;
    return { examId, enabled: Boolean(row.enabled), questions };
  }

  async saveConfig(config: PracticalConfig): Promise<void> {
    await this.db('practical_configs')
      .insert({
        exam_id: config.examId,
        enabled: config.enabled,
        questions_json: JSON.stringify(config.questions),
        updated_at: new Date()
      })
      .onConflict('exam_id')
      .merge();
  }

  async getAssignment(attemptId: string): Promise<PracticalAssignment | null> {
    const row = await this.db<AssignmentRow>('practical_assignments').where({ attempt_id: attemptId }).first();
    return row ? mapAssignment(row) : null;
  }

  async createAssignment(a: Omit<PracticalAssignment, 'upload'>): Promise<void> {
    await this.db('practical_assignments')
      .insert({
        attempt_id: a.attemptId,
        exam_id: a.examId,
        question_number: a.questionNumber,
        question_text: a.questionText
      })
      .onConflict('attempt_id')
      .ignore();
  }

  async saveUpload(attemptId: string, upload: UploadedFile): Promise<void> {
    await this.db('practical_assignments')
      .where({ attempt_id: attemptId })
      .update({
        file_name: upload.fileName,
        s3_key: upload.s3Key,
        s3_version_id: upload.s3VersionId,
        file_size: upload.fileSize,
        uploaded_at: new Date(upload.uploadedAt)
      });
  }

  async listAssignments(examId: string): Promise<PracticalAssignment[]> {
    const rows = await this.db<AssignmentRow>('practical_assignments').where({ exam_id: examId });
    return rows.map(mapAssignment);
  }
}
