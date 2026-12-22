import { ApiErrorBody } from '../types/api';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details: unknown[];

  constructor(status: number, code: string, message: string, details: unknown[] = []) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

const STATE_CHANGING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAuthRedirect?: boolean } = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers || {});

  if (STATE_CHANGING.has(method)) {
    headers.set('X-Requested-With', 'exam-portal');
  }

  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, {
    ...options,
    method,
    headers,
    credentials: 'include'
  });

  if (response.status === 401 && !options.skipAuthRedirect && unauthorizedHandler) {
    unauthorizedHandler();
  }

  const contentType = response.headers.get('content-type') || '';
  if (!response.ok) {
    if (contentType.includes('application/json')) {
      const body = (await response.json().catch(() => null)) as ApiErrorBody | null;
      if (body?.error) {
        throw new ApiError(
          response.status,
          body.error.code || 'API_ERROR',
          body.error.message || 'Request failed',
          body.error.details || []
        );
      }
    }
    throw new ApiError(response.status, 'HTTP_ERROR', `Request failed with status ${response.status}`);
  }

  if (contentType.includes('application/json')) {
    return (await response.json()) as T;
  }

  return (await response.blob()) as unknown as T;
}

export async function downloadFile(path: string, fallbackFilename: string): Promise<void> {
  const response = await fetch(path, { credentials: 'include' });
  if (response.status === 401 && unauthorizedHandler) {
    unauthorizedHandler();
    throw new ApiError(401, 'UNAUTHORIZED', 'Session expired');
  }
  if (!response.ok) {
    throw new ApiError(response.status, 'DOWNLOAD_ERROR', 'Failed to download file');
  }

  const disposition = response.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const filename = match?.[1] || fallbackFilename;

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
