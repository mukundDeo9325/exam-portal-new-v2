import {
  AdminResultRow,
  ApiListSuccess,
  ApiSuccess,
  AttemptDetail,
  AttemptSummaryItem,
  AuthUser,
  ExamItem,
  ExamResultSummary,
  LiveMonitorAttempt,
  QuestionImportSummary,
  QuestionItem,
  StudentResultDetail,
  StudentResultSummary,
  UserItem
} from '../types/api';
import { apiRequest } from './client';

export const authApi = {
  login: (payload: { email: string; password: string }) =>
    apiRequest<ApiSuccess<{ user: AuthUser }>>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuthRedirect: true
    }),
  logout: () =>
    apiRequest<ApiSuccess<{ loggedOut: boolean }>>('/api/auth/logout', {
      method: 'POST',
      skipAuthRedirect: true
    }),
  me: () =>
    apiRequest<ApiSuccess<{ user: AuthUser }>>('/api/auth/me', {
      skipAuthRedirect: true
    }),
  changePassword: (payload: { currentPassword: string; newPassword: string }) =>
    apiRequest<ApiSuccess<{ changed: boolean }>>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(payload)
    })
};

export const usersApi = {
  list: (params: { page?: number; pageSize?: number; search?: string; role?: string }) => {
    const sp = new URLSearchParams();
    if (params.page) sp.set('page', String(params.page));
    if (params.pageSize) sp.set('pageSize', String(params.pageSize));
    if (params.search) sp.set('search', params.search);
    if (params.role) sp.set('role', params.role);
    return apiRequest<ApiListSuccess<UserItem>>(`/api/users?${sp.toString()}`);
  },
  create: (payload: { name: string; email: string; password: string; role: 'ADMIN' | 'STUDENT' }) =>
    apiRequest<ApiSuccess<UserItem>>('/api/users', { method: 'POST', body: JSON.stringify(payload) }),
  update: (id: string, payload: { name?: string; active?: boolean }) =>
    apiRequest<ApiSuccess<UserItem>>(`/api/users/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  resetPassword: (id: string) =>
    apiRequest<ApiSuccess<{ id: string; temporaryPassword: string; mustChangePassword: boolean }>>(
      `/api/users/${id}/reset-password`,
      { method: 'POST', body: JSON.stringify({}) }
    ),
  importCsv: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return apiRequest<ApiSuccess<{ created: number; skipped: number; errors: { row: number; message: string }[] }>>(
      '/api/users/import',
      { method: 'POST', body: form }
    );
  }
};

export const questionsApi = {
  list: (params: {
    page?: number;
    pageSize?: number;
    search?: string;
    subject?: string;
    topic?: string;
    difficulty?: string;
  }) => {
    const sp = new URLSearchParams();
    if (params.page) sp.set('page', String(params.page));
    if (params.pageSize) sp.set('pageSize', String(params.pageSize));
    if (params.search) sp.set('search', params.search);
    if (params.subject) sp.set('subject', params.subject);
    if (params.topic) sp.set('topic', params.topic);
    if (params.difficulty) sp.set('difficulty', params.difficulty);
    return apiRequest<ApiListSuccess<QuestionItem>>(`/api/questions?${sp.toString()}`);
  },
  create: (payload: Omit<QuestionItem, 'id' | 'version' | 'createdAt' | 'updatedAt'>) =>
    apiRequest<ApiSuccess<QuestionItem>>('/api/questions', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  update: (id: string, payload: Omit<QuestionItem, 'id' | 'version' | 'createdAt' | 'updatedAt'>) =>
    apiRequest<ApiSuccess<QuestionItem>>(`/api/questions/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  remove: (id: string) =>
    apiRequest<ApiSuccess<{ deleted: boolean }>>(`/api/questions/${id}`, { method: 'DELETE' }),
  importFile: (file: File, dryRun: boolean) => {
    const form = new FormData();
    form.append('file', file);
    return apiRequest<ApiSuccess<QuestionImportSummary>>(`/api/questions/import?dryRun=${dryRun}`, {
      method: 'POST',
      body: form
    });
  }
};

export const examsApi = {
  listAdmin: (params: { page?: number; pageSize?: number; search?: string; status?: string }) => {
    const sp = new URLSearchParams();
    if (params.page) sp.set('page', String(params.page));
    if (params.pageSize) sp.set('pageSize', String(params.pageSize));
    if (params.search) sp.set('search', params.search);
    if (params.status) sp.set('status', params.status);
    return apiRequest<ApiListSuccess<ExamItem>>(`/api/exams?${sp.toString()}`);
  },
  listMine: () => apiRequest<ApiListSuccess<ExamItem>>('/api/exams/mine'),
  get: (id: string) => apiRequest<ApiSuccess<ExamItem>>(`/api/exams/${id}`),
  create: (payload: Omit<ExamItem, 'id' | 'status' | 'questionIds' | 'studentIds'>) =>
    apiRequest<ApiSuccess<ExamItem>>('/api/exams', { method: 'POST', body: JSON.stringify(payload) }),
  update: (id: string, payload: Omit<ExamItem, 'id' | 'status' | 'questionIds' | 'studentIds'>) =>
    apiRequest<ApiSuccess<ExamItem>>(`/api/exams/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  remove: (id: string) =>
    apiRequest<ApiSuccess<{ deleted: boolean }>>(`/api/exams/${id}`, { method: 'DELETE' }),
  setQuestions: (id: string, questionIds: string[]) =>
    apiRequest<ApiSuccess<{ examId: string; questionIds: string[] }>>(`/api/exams/${id}/questions`, {
      method: 'PUT',
      body: JSON.stringify({ questionIds })
    }),
  setAssignments: (id: string, studentIds: string[]) =>
    apiRequest<ApiSuccess<{ examId: string; studentIds: string[] }>>(`/api/exams/${id}/assignments`, {
      method: 'PUT',
      body: JSON.stringify({ studentIds })
    }),
  publish: (id: string) =>
    apiRequest<ApiSuccess<ExamItem>>(`/api/exams/${id}/publish`, { method: 'POST', body: JSON.stringify({}) }),
  close: (id: string) =>
    apiRequest<ApiSuccess<ExamItem>>(`/api/exams/${id}/close`, { method: 'POST', body: JSON.stringify({}) })
};

export const attemptsApi = {
  startOrResume: (examId: string) =>
    apiRequest<ApiSuccess<AttemptDetail>>('/api/attempts', {
      method: 'POST',
      body: JSON.stringify({ examId })
    }),
  listMine: () => apiRequest<ApiListSuccess<AttemptSummaryItem>>('/api/attempts/mine'),
  get: (id: string) => apiRequest<ApiSuccess<AttemptDetail>>(`/api/attempts/${id}`),
  saveAnswer: (
    attemptId: string,
    questionId: string,
    payload: { selected: string[]; markedForReview: boolean; seq: number }
  ) =>
    apiRequest<ApiSuccess<{ saved: boolean; ignored: boolean }>>(
      `/api/attempts/${attemptId}/answers/${questionId}`,
      { method: 'PUT', body: JSON.stringify(payload) }
    ),
  submit: (attemptId: string) =>
    apiRequest<ApiSuccess<{ id: string; status: string; submittedAt: string }>>(
      `/api/attempts/${attemptId}/submit`,
      { method: 'POST', body: JSON.stringify({}) }
    ),
  listAdminMonitor: (examId: string, page = 1, pageSize = 100) =>
    apiRequest<ApiListSuccess<LiveMonitorAttempt>>(
      `/api/attempts?examId=${encodeURIComponent(examId)}&page=${page}&pageSize=${pageSize}`
    )
};

export const resultsApi = {
  listMine: () => apiRequest<ApiListSuccess<StudentResultSummary>>('/api/results/mine'),
  getMineDetail: (attemptId: string) =>
    apiRequest<ApiSuccess<StudentResultDetail>>(`/api/results/mine/${attemptId}`),
  listAdmin: (examId: string, page = 1, pageSize = 50) =>
    apiRequest<ApiListSuccess<AdminResultRow>>(
      `/api/results?examId=${encodeURIComponent(examId)}&page=${page}&pageSize=${pageSize}`
    ),
  summary: (examId: string) =>
    apiRequest<ApiSuccess<ExamResultSummary>>(
      `/api/results/summary?examId=${encodeURIComponent(examId)}`
    ),
  publish: (examId: string) =>
    apiRequest<ApiSuccess<{ examId: string; publishedCount: number }>>('/api/results/publish', {
      method: 'POST',
      body: JSON.stringify({ examId })
    }),
  regrade: (examId: string) =>
    apiRequest<ApiSuccess<{ examId: string; affectedAttempts: number; changedScores: number }>>(
      '/api/results/regrade',
      { method: 'POST', body: JSON.stringify({ examId }) }
    )
};
