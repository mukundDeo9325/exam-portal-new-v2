import { apiRequest } from '../api/client';
import { ApiSuccess } from '../types/api';

export type StudentPractical =
  | { enabled: false }
  | {
      enabled: true;
      questionText: string;
      maxBytes: number;
      open: boolean;
      upload: { fileName: string; fileSize: number; uploadedAt: string } | null;
    };

export interface PracticalConfig {
  examId: string;
  enabled: boolean;
  questions: string[];
}

export interface PracticalSubmission {
  attemptId: string;
  studentName: string;
  studentEmail: string;
  status: string;
  questionNumber: number;
  questionText: string;
  fileName: string | null;
  fileSize: number | null;
  uploadedAt: string | null;
}

const base = '/api/attempts/practical';
const json = (method: string, body: unknown) => ({ method, body: JSON.stringify(body) });

export const practicalApi = {
  get: (attemptId: string) => apiRequest<ApiSuccess<StudentPractical>>(`${base}/attempts/${attemptId}`),
  uploadUrl: (attemptId: string, file: File) =>
    apiRequest<ApiSuccess<{ url: string; fields: Record<string, string>; key: string }>>(
      `${base}/attempts/${attemptId}/upload-url`,
      json('POST', { fileName: file.name, fileSize: file.size })
    ),
  confirm: (attemptId: string, key: string) =>
    apiRequest<ApiSuccess<StudentPractical>>(`${base}/attempts/${attemptId}/confirm`, json('POST', { key })),
  getConfig: (examId: string) => apiRequest<ApiSuccess<PracticalConfig>>(`${base}/exams/${examId}`),
  saveConfig: (examId: string, payload: { enabled: boolean; questions: string[] }) =>
    apiRequest<ApiSuccess<PracticalConfig>>(`${base}/exams/${examId}`, json('PUT', payload)),
  submissions: (examId: string) =>
    apiRequest<ApiSuccess<PracticalSubmission[]>>(`${base}/exams/${examId}/submissions`),
  videoUrl: (attemptId: string, download: boolean) =>
    apiRequest<ApiSuccess<{ url: string }>>(`${base}/videos/${attemptId}${download ? '?download=1' : ''}`)
};

export const formatMb = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
