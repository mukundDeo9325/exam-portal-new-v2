import crypto from 'crypto';
import { AppError } from '../middleware/errorHandler';
import { IResultRepository, ResultRecord } from '../repositories/resultRepository';
import { IAwsNotifier } from './awsService';
import { IResultInternalClient } from './internalClient';
import { scoreAttempt } from './scoringEngine';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface ExamSummary {
  examId: string;
  examTitle: string;
  attempted: number;
  average: number;
  highest: number;
  lowest: number;
  passCount: number;
  passRate: number;
  perQuestion: {
    questionId: string;
    text: string;
    correctCount: number;
    wrongCount: number;
    unansweredCount: number;
    correctPercentage: number;
  }[];
  rankList: {
    rank: number;
    attemptId: string;
    studentId: string;
    studentName: string;
    studentEmail: string;
    score: number;
    maxScore: number;
    percentage: number;
    passed: boolean;
    submittedAt: string;
  }[];
}

export function buildExamSummary(examId: string, results: ResultRecord[]): ExamSummary {
  if (results.length === 0) {
    return {
      examId,
      examTitle: '',
      attempted: 0,
      average: 0,
      highest: 0,
      lowest: 0,
      passCount: 0,
      passRate: 0,
      perQuestion: [],
      rankList: []
    };
  }

  const scores = results.map((r) => r.score);
  const sum = scores.reduce((a, b) => a + b, 0);
  const passCount = results.filter((r) => r.passed).length;

  const qStats = new Map<
    string,
    { questionId: string; text: string; correctCount: number; wrongCount: number; unansweredCount: number }
  >();

  for (const r of results) {
    for (const d of r.details) {
      let entry = qStats.get(d.questionId);
      if (!entry) {
        entry = {
          questionId: d.questionId,
          text: d.text,
          correctCount: 0,
          wrongCount: 0,
          unansweredCount: 0
        };
        qStats.set(d.questionId, entry);
      }
      if (d.status === 'CORRECT') entry.correctCount++;
      else if (d.status === 'WRONG') entry.wrongCount++;
      else entry.unansweredCount++;
    }
  }

  const sorted = [...results].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return Date.parse(a.submittedAt) - Date.parse(b.submittedAt);
  });

  let currentRank = 0;
  let lastScore: number | null = null;
  const rankList = sorted.map((r, idx) => {
    if (lastScore === null || r.score < lastScore) {
      currentRank = idx + 1;
      lastScore = r.score;
    }
    return {
      rank: currentRank,
      attemptId: r.attemptId,
      studentId: r.studentId,
      studentName: r.studentName,
      studentEmail: r.studentEmail,
      score: r.score,
      maxScore: r.maxScore,
      percentage: r.percentage,
      passed: r.passed,
      submittedAt: r.submittedAt
    };
  });

  return {
    examId,
    examTitle: results[0].examTitle,
    attempted: results.length,
    average: round2(sum / results.length),
    highest: Math.max(...scores),
    lowest: Math.min(...scores),
    passCount,
    passRate: round2((passCount / results.length) * 100),
    perQuestion: Array.from(qStats.values()).map((q) => ({
      ...q,
      correctPercentage: round2((q.correctCount / results.length) * 100)
    })),
    rankList
  };
}

export class ResultService {
  constructor(
    private readonly resultRepo: IResultRepository,
    private readonly internalClient: IResultInternalClient,
    private readonly awsNotifier: IAwsNotifier
  ) {}

  async listStudentResults(studentId: string) {
    const list = await this.resultRepo.listVisibleForStudent(studentId);
    return list.map((r) => ({
      id: r.id,
      attemptId: r.attemptId,
      examId: r.examId,
      examTitle: r.examTitle,
      totalQuestions: r.totalQuestions,
      attemptedCount: r.attemptedCount,
      correctCount: r.correctCount,
      wrongCount: r.wrongCount,
      unansweredCount: r.unansweredCount,
      score: r.score,
      maxScore: r.maxScore,
      percentage: r.percentage,
      passed: r.passed,
      submittedAt: r.submittedAt,
      publishedAt: r.publishedAt
    }));
  }

  async getStudentResultDetail(studentId: string, attemptId: string) {
    const result = await this.resultRepo.findByAttemptId(attemptId);
    if (!result) throw new AppError(404, 'RESULT_NOT_FOUND', 'Result not found');
    if (result.studentId !== studentId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only view your own result');
    }
    if (!result.published || !result.showResultToStudent) {
      throw new AppError(403, 'RESULT_NOT_PUBLISHED', 'Result is not available to students yet');
    }
    return result;
  }

  async listAdminResults(params: { examId: string; page: number; pageSize: number; search?: string }) {
    const { items, total } = await this.resultRepo.listByExam(params);
    return {
      data: items.map((r) => ({
        id: r.id,
        attemptId: r.attemptId,
        examId: r.examId,
        examTitle: r.examTitle,
        studentId: r.studentId,
        studentName: r.studentName,
        studentEmail: r.studentEmail,
        score: r.score,
        maxScore: r.maxScore,
        percentage: r.percentage,
        passed: r.passed,
        correctCount: r.correctCount,
        wrongCount: r.wrongCount,
        unansweredCount: r.unansweredCount,
        published: r.published,
        submittedAt: r.submittedAt
      })),
      meta: { page: params.page, pageSize: params.pageSize, total }
    };
  }

  async getExamSummary(examId: string): Promise<ExamSummary> {
    const results = await this.resultRepo.listAllByExam(examId);
    return buildExamSummary(examId, results);
  }

  async publishResults(examId: string) {
    const examMeta = await this.internalClient.fetchExamMetadata(examId);
    const updatedCount = await this.resultRepo.publishByExam(examId, examMeta?.showResultToStudent);
    const title = examMeta?.title || examId;

    await this.awsNotifier.publishAdminAlert(
      `Results Published: ${title}`,
      `Results for exam "${title}" (${examId}) have been published for ${updatedCount} attempts at ${new Date().toISOString()}.`
    );

    return {
      examId,
      publishedCount: updatedCount,
      showResultToStudent: examMeta?.showResultToStudent ?? true
    };
  }

  async regradeExam(examId: string, adminId: string) {
    const results = await this.resultRepo.listAllByExam(examId);
    if (results.length === 0) {
      throw new AppError(404, 'NO_RESULTS_FOUND', 'No scored attempts found for this exam');
    }

    const questionIds = Array.from(
      new Set(results.flatMap((r) => r.details.map((d) => d.questionId)))
    );
    const latestQuestions = await this.internalClient.fetchQuestionsByIds(questionIds);
    const keyMap = new Map(latestQuestions.map((q) => [q.id, q]));

    let changedScores = 0;
    const changes: { attemptId: string; oldScore: number; newScore: number }[] = [];

    for (const r of results) {
      const updatedQuestions = r.details.map((d) => {
        const latest = keyMap.get(d.questionId);
        return {
          id: d.questionId,
          text: d.text,
          type: d.type,
          options: d.options,
          correct: latest ? latest.correct : d.correct,
          explanation: latest ? latest.explanation : d.explanation
        };
      });

      const answers = r.details.map((d) => ({
        questionId: d.questionId,
        selected: d.selected
      }));

      const recomputed = scoreAttempt({
        questions: updatedQuestions,
        answers,
        marksPerQuestion: r.marksPerQuestion,
        negativeMarks: r.negativeMarks,
        passPercentage: r.passPercentage
      });

      if (recomputed.score !== r.score || recomputed.passed !== r.passed) {
        changedScores++;
        changes.push({ attemptId: r.attemptId, oldScore: r.score, newScore: recomputed.score });
      }

      await this.resultRepo.updateScore(r.id, {
        attemptedCount: recomputed.attemptedCount,
        correctCount: recomputed.correctCount,
        wrongCount: recomputed.wrongCount,
        unansweredCount: recomputed.unansweredCount,
        score: recomputed.score,
        maxScore: recomputed.maxScore,
        percentage: recomputed.percentage,
        passed: recomputed.passed,
        details: recomputed.details
      });
    }

    await this.resultRepo.createRegradeAudit({
      id: crypto.randomUUID(),
      examId,
      triggeredBy: adminId,
      affectedAttempts: results.length,
      changedScores,
      details: { changes }
    });

    return {
      examId,
      affectedAttempts: results.length,
      changedScores
    };
  }
}
