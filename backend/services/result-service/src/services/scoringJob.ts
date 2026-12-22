import crypto from 'crypto';
import { logger } from '../logger';
import { IResultRepository } from '../repositories/resultRepository';
import { IResultInternalClient, SubmittedAttemptPayload } from './internalClient';
import { scoreAttempt } from './scoringEngine';

const CURSOR_KEY = 'last_synced_submitted_at';
const OVERLAP_MS = 60_000;

export class ScoringJob {
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly resultRepo: IResultRepository,
    private readonly internalClient: IResultInternalClient,
    private readonly intervalMs = 10_000
  ) {}

  async scoreSubmittedAttempt(attempt: SubmittedAttemptPayload): Promise<boolean> {
    const computed = scoreAttempt({
      questions: attempt.paperSnapshot.questions,
      answers: attempt.answers,
      marksPerQuestion: attempt.paperSnapshot.exam.marksPerQuestion,
      negativeMarks: attempt.paperSnapshot.exam.negativeMarks,
      passPercentage: attempt.paperSnapshot.exam.passPercentage
    });

    return this.resultRepo.insertIfNotExists({
      id: crypto.randomUUID(),
      attemptId: attempt.id,
      examId: attempt.examId,
      examTitle: attempt.examTitle || attempt.paperSnapshot.exam.title,
      studentId: attempt.studentId,
      studentName: attempt.studentName,
      studentEmail: attempt.studentEmail,
      totalQuestions: computed.totalQuestions,
      attemptedCount: computed.attemptedCount,
      correctCount: computed.correctCount,
      wrongCount: computed.wrongCount,
      unansweredCount: computed.unansweredCount,
      score: computed.score,
      maxScore: computed.maxScore,
      percentage: computed.percentage,
      passed: computed.passed,
      passPercentage: attempt.paperSnapshot.exam.passPercentage,
      marksPerQuestion: attempt.paperSnapshot.exam.marksPerQuestion,
      negativeMarks: attempt.paperSnapshot.exam.negativeMarks,
      published: false,
      publishedAt: null,
      showResultToStudent: attempt.paperSnapshot.exam.showResultToStudent,
      submittedAt: attempt.submittedAt,
      details: computed.details
    });
  }

  async runOnce(): Promise<{ fetched: number; newlyScored: number }> {
    if (this.running) return { fetched: 0, newlyScored: 0 };
    this.running = true;
    try {
      const cursor = await this.resultRepo.getSyncCursor(CURSOR_KEY);
      let since: string | undefined;
      if (cursor) {
        const ms = Date.parse(cursor);
        if (!Number.isNaN(ms)) {
          since = new Date(Math.max(0, ms - OVERLAP_MS)).toISOString();
        }
      }

      const attempts = await this.internalClient.fetchSubmittedAttempts(since);
      let newlyScored = 0;
      let latestSubmittedAt = cursor;

      for (const attempt of attempts) {
        const inserted = await this.scoreSubmittedAttempt(attempt);
        if (inserted) newlyScored++;
        if (
          attempt.submittedAt &&
          (!latestSubmittedAt || Date.parse(attempt.submittedAt) > Date.parse(latestSubmittedAt))
        ) {
          latestSubmittedAt = attempt.submittedAt;
        }
      }

      if (latestSubmittedAt && latestSubmittedAt !== cursor) {
        await this.resultRepo.setSyncCursor(CURSOR_KEY, latestSubmittedAt);
      }

      if (newlyScored > 0) {
        logger.info({ fetched: attempts.length, newlyScored }, 'Scored submitted attempts');
      }
      return { fetched: attempts.length, newlyScored };
    } catch (err) {
      logger.error(
        { err: err instanceof Error ? err.message : String(err) },
        'Scoring background job iteration failed'
      );
      return { fetched: 0, newlyScored: 0 };
    } finally {
      this.running = false;
    }
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.runOnce();
    }, this.intervalMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
