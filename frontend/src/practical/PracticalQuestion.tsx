import { CheckCircle2, Upload } from 'lucide-react';
import React from 'react';
import { Badge } from '../components/ui/Badge';
import { formatMb } from './api';
import { usePracticalUpload } from './usePracticalUpload';

export function PracticalQuestion({
  number,
  state
}: {
  number: number;
  state: ReturnType<typeof usePracticalUpload>;
}) {
  const { practical, progress, uploading, error, upload } = state;
  if (!practical) return null;

  return (
    <>
      <Badge tone="primary">Practical (video upload)</Badge>
      <p className="whitespace-pre-wrap text-base font-medium leading-relaxed text-slate-900 dark:text-slate-100">
        {number}. {practical.questionText}
      </p>

      {practical.upload && (
        <div className="flex items-start gap-2 rounded-xl border border-success-600 bg-success-50 p-4 text-sm text-success-700 dark:bg-success-600/20 dark:text-green-200">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span className="break-all">
            Uploaded: {practical.upload.fileName} ({formatMb(practical.upload.fileSize)})
          </span>
        </div>
      )}

      {uploading ? (
        <div className="space-y-2" role="status">
          <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
            <div className="h-full bg-primary-600" style={{ width: `${progress}%` }} />
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Uploading... {progress}%. You can answer other questions, but keep this tab open.
          </p>
        </div>
      ) : (
        practical.open && (
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800/60">
            <Upload className="h-6 w-6" />
            <span className="font-medium">{practical.upload ? 'Replace video' : 'Choose video file'}</span>
            <span className="text-xs text-slate-500">MP4, MOV, WEBM, MKV or AVI, up to 300 MB</span>
            <input
              type="file"
              accept=".mp4,.mov,.webm,.mkv,.avi"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void upload(file);
              }}
            />
          </label>
        )
      )}

      {error && (
        <p role="alert" className="text-sm font-medium text-danger-600">
          {error}
        </p>
      )}
    </>
  );
}
