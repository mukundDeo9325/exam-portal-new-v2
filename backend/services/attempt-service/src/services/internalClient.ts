import { AppConfig } from '../config';
import { logger } from '../logger';
import { AppError } from '../middleware/errorHandler';
import { PaperSnapshot, SnapshotQuestion } from '../repositories/attemptRepository';

export interface ExamPaperResponse {
  exam: PaperSnapshot['exam'];
  questions: SnapshotQuestion[];
}

export interface IInternalClient {
  fetchExamPaper(examId: string, studentId: string): Promise<ExamPaperResponse>;
  fetchStudentProfile(studentId: string): Promise<{ name: string; email: string } | null>;
}

export class InternalHttpClient implements IInternalClient {
  constructor(private readonly config: AppConfig) {}

  async fetchExamPaper(examId: string, studentId: string): Promise<ExamPaperResponse> {
    const url = `${this.config.examServiceUrl}/internal/exams/${encodeURIComponent(
      examId
    )}/paper?studentId=${encodeURIComponent(studentId)}`;
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'GET',
        headers: { 'X-Internal-Key': this.config.internalApiKey },
        signal: AbortSignal.timeout(5000)
      });
    } catch {
      throw new AppError(503, 'EXAM_SERVICE_UNAVAILABLE', 'Exam service is temporarily unavailable');
    }

    const body = (await response.json().catch(() => ({}))) as {
      data?: ExamPaperResponse;
      error?: { code?: string; message?: string };
    };

    if (!response.ok) {
      throw new AppError(
        response.status >= 400 && response.status < 500 ? response.status : 503,
        body.error?.code || 'EXAM_PAPER_ERROR',
        body.error?.message || 'Unable to fetch exam paper'
      );
    }

    if (!body.data) {
      throw new AppError(503, 'EXAM_PAPER_INVALID', 'Invalid response from exam service');
    }
    return body.data;
  }

  async fetchStudentProfile(studentId: string): Promise<{ name: string; email: string } | null> {
    const url = `${this.config.authServiceUrl}/internal/users?ids=${encodeURIComponent(studentId)}`;
    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: { 'X-Internal-Key': this.config.internalApiKey },
        signal: AbortSignal.timeout(3000)
      });
      if (!response.ok) return null;
      const body = (await response.json()) as { data?: { id: string; name: string; email: string }[] };
      const user = body.data?.[0];
      return user ? { name: user.name, email: user.email } : null;
    } catch (err) {
      logger.warn(
        { studentId, err: err instanceof Error ? err.message : String(err) },
        'auth-service unreachable; falling back to JWT claims for student profile'
      );
      return null;
    }
  }
}
