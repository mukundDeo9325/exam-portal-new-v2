import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useToast } from '../components/ui/Toast';
import { practicalApi } from './api';

// Sends the file straight to S3. XMLHttpRequest is used because fetch cannot report upload progress.
function postToStorage(
  url: string,
  fields: Record<string, string>,
  file: File,
  onProgress: (percent: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    Object.entries(fields).forEach(([k, v]) => form.append(k, v));
    form.append('file', file); // S3 requires the file to be the last field
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new Error(`Storage rejected the upload (status ${xhr.status})`));
    xhr.onerror = () => reject(new Error('Network error while uploading. Please retry.'));
    xhr.send(form);
  });
}

// Lives in the exam page (not the question card) so an upload keeps going while other questions are open.
export function usePracticalUpload(attemptId: string | undefined, active: boolean) {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['practical', attemptId],
    queryFn: () => practicalApi.get(attemptId!),
    enabled: Boolean(attemptId) && active,
    refetchOnWindowFocus: false
  });
  const data = query.data?.data;
  const practical = data?.enabled ? data : null;

  const upload = async (file: File) => {
    if (!attemptId || !practical || progress !== null) return;
    setError(null);
    if (!/\.(mp4|mov|webm|mkv|avi)$/i.test(file.name)) {
      setError('Choose an MP4, MOV, WEBM, MKV or AVI video.');
      return;
    }
    if (file.size === 0 || file.size > practical.maxBytes) {
      setError('The video must be between 1 byte and 300 MB.');
      return;
    }
    setProgress(0);
    try {
      const ticket = (await practicalApi.uploadUrl(attemptId, file)).data;
      await postToStorage(ticket.url, ticket.fields, file, setProgress);
      const saved = await practicalApi.confirm(attemptId, ticket.key);
      queryClient.setQueryData(['practical', attemptId], saved);
      pushToast('success', 'Practical video uploaded');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upload failed. Please retry.';
      setError(message);
      pushToast('error', message);
    } finally {
      setProgress(null);
    }
  };

  return {
    practical,
    loadFailed: query.isError,
    retry: () => void query.refetch(),
    progress,
    uploading: progress !== null,
    error,
    upload
  };
}
