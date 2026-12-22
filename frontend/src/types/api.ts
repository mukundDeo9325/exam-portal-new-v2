export type UserRole = 'ADMIN' | 'STUDENT';
export type Difficulty = 'EASY' | 'MEDIUM' | 'HARD';
export type QuestionType = 'SINGLE' | 'MULTIPLE';
export type ExamStatus = 'DRAFT' | 'PUBLISHED' | 'CLOSED';
export type AttemptStatus = 'IN_PROGRESS' | 'SUBMITTED' | 'AUTO_SUBMITTED';

export interface ApiMeta {
  page: number;
  pageSize: number;
  total: number;
}

export interface ApiSuccess<T> {
  data: T;
}

export interface ApiListSuccess<T> {
  data: T[];
  meta: ApiMeta;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details: unknown[];
  };
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  mustChangePassword: boolean;
}

export interface UserItem {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  mustChangePassword: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface QuestionOption {
  key: 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
  text: string;
}

export interface QuestionItem {
  id: string;
  subject: string;
  topic: string;
  difficulty: Difficulty;
  type: QuestionType;
  text: string;
  options: QuestionOption[];
  correct: string[];
  explanation: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface QuestionImportSummary {
  valid: number;
  invalid: number;
  duplicates: number;
  errors: { row: number; message: string }[];
}

export interface ExamItem {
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
  questionIds?: string[];
  studentIds?: string[];
}

export interface AttemptSummaryItem {
  id: string;
  examId: string;
  title: string;
  status: AttemptStatus;
  startedAt: string;
  deadlineAt: string;
  submittedAt: string | null;
}

export interface AttemptAnswer {
  questionId: string;
  selected: string[];
  markedForReview: boolean;
  seq: number;
}

export interface AttemptQuestion {
  id: string;
  text: string;
  type: QuestionType;
  options: { key: string; text: string }[];
}

export interface AttemptDetail {
  id: string;
  examId: string;
  title: string;
  status: AttemptStatus;
  serverTime: string;
  deadlineAt: string;
  questions: AttemptQuestion[];
  answers: AttemptAnswer[];
}

export interface LiveMonitorAttempt {
  id: string;
  examId: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  status: AttemptStatus;
  startedAt: string;
  deadlineAt: string;
  submittedAt: string | null;
  answeredCount: number;
  totalQuestions: number;
}

export interface StudentResultSummary {
  id: string;
  attemptId: string;
  examId: string;
  examTitle: string;
  totalQuestions: number;
  attemptedCount: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  score: number;
  maxScore: number;
  percentage: number;
  passed: boolean;
  submittedAt: string;
  publishedAt: string | null;
}

export interface ScoredQuestionDetail {
  questionId: string;
  text: string;
  type: QuestionType;
  options: { key: string; text: string }[];
  selected: string[];
  correct: string[];
  explanation: string;
  status: 'CORRECT' | 'WRONG' | 'UNANSWERED';
  marksAwarded: number;
}

export interface StudentResultDetail extends StudentResultSummary {
  details: ScoredQuestionDetail[];
}

export interface AdminResultRow {
  id: string;
  attemptId: string;
  examId: string;
  examTitle: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  score: number;
  maxScore: number;
  percentage: number;
  passed: boolean;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  published: boolean;
  submittedAt: string;
}

export interface ExamResultSummary {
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
