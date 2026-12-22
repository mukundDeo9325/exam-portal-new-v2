import { AppConfig } from '../config';
import { logger } from '../logger';
import { AppError } from '../middleware/errorHandler';
import { ScoringAnswerInput, ScoringQuestionInput } from './scoringEngine';

export interface SubmittedAttemptPayload {
  id: string;
  examId: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  examTitle: string;
  status: 'SUBMITTED' | 'AUTO_SUBMITTED';
  submittedAt: string;
  paperSnapshot: {
    exam: {
      id: string;
      title: string;
      marksPerQuestion: number;
      negativeMarks: number;
      passPercentage: number;
      showResultToStudent: boolean;
    };
    questions: ScoringQuestionInput[];
  };
  answers: ScoringAnswerInput[];
}

export interface InternalQuestionKey {
  id: string;
  correct: string[];
  explanation: string;
  version: number;
}

export interface IResultInternalClient {
  fetchSubmittedAttempts(since?: string): Promise<SubmittedAttemptPayload[]>;
  fetchQuestionsByIds(ids: string[]): Promise<InternalQuestionKey[]>;
  fetchExamMetadata(examId: string): Promise<{ id: string; title: string; showResultToStudent: boolean } | null>;
}

export class ResultInternalHttpClient implements IResultInternalClient {
  constructor(private readonly config: AppConfig) {}

  async fetchSubmittedAttempts(since?: string): Promise<SubmittedAttemptPayload[]> {
    const query = since ? `?since=${encodeURIComponent(since)}` : '';
    const url = `${this.config.attemptServiceUrl}/internal/attempts/submitted${query}`;
    const response = await fetch(url, {
      method: 'GET',
      headers: { 'X-Internal-Key': this.config.internalApiKey },
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) {
      throw new Error(`attempt-service responded with ${response.status}`);
    }
    const body = (await response.json()) as { data?: SubmittedAttemptPayload[] };
    return body.data || [];
  }

  async fetchQuestionsByIds(ids: string[]): Promise<InternalQuestionKey[]> {
    if (ids.length === 0) return [];
    const url = `${this.config.examServiceUrl}/internal/questions?ids=${encodeURIComponent(ids.join(','))}`;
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
    if (!response.ok) {
      throw new AppError(503, 'EXAM_SERVICE_ERROR', 'Failed to fetch latest answer keys from exam service');
    }
    const body = (await response.json()) as { data?: InternalQuestionKey[] };
    return body.data || [];
  }

  async fetchExamMetadata(
    examId: string
  ): Promise<{ id: string; title: string; showResultToStudent: boolean } | null> {
    const url = `${this.config.examServiceUrl}/internal/exams/${encodeURIComponent(examId)}`;
    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: { 'X-Internal-Key': this.config.internalApiKey },
        signal: AbortSignal.timeout(4000)
      });
      if (!response.ok) return null;
      const body = (await response.json()) as {
        data?: { id: string; title: string; showResultToStudent: boolean };
      };
      return body.data || null;
    } catch (err) {
      logger.warn(
        { examId, err: err instanceof Error ? err.message : String(err) },
        'exam-service unreachable during publish metadata check; using stored setting'
      );
      return null;
    }
  }
}
