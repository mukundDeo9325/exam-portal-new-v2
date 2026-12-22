import { AppConfig } from '../config';
import { AppError } from '../middleware/errorHandler';

export interface IAttemptChecker {
  hasExamStarted(examId: string): Promise<boolean>;
}

export class AttemptServiceClient implements IAttemptChecker {
  constructor(private readonly config: AppConfig) {}

  async hasExamStarted(examId: string): Promise<boolean> {
    const url = `${this.config.attemptServiceUrl}/internal/attempts/exam/${encodeURIComponent(examId)}/has-started`;
    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: { 'X-Internal-Key': this.config.internalApiKey },
        signal: AbortSignal.timeout(5000)
      });
      if (!response.ok) {
        throw new Error(`attempt-service responded with ${response.status}`);
      }
      const json = (await response.json()) as { data?: { hasStarted?: boolean } };
      return Boolean(json.data?.hasStarted);
    } catch {
      throw new AppError(
        503,
        'ATTEMPT_SERVICE_UNAVAILABLE',
        'Cannot verify active student attempts right now; editing a published exam is temporarily blocked'
      );
    }
  }
}
