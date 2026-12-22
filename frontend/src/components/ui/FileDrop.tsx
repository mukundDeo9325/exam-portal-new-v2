import { UploadCloud } from 'lucide-react';
import React, { useRef, useState } from 'react';

export function FileDrop({
  accept,
  label,
  file,
  onFileSelect
}: {
  accept: string;
  label: string;
  file: File | null;
  onFileSelect: (file: File) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const handleFiles = (files: FileList | null) => {
    const selected = files?.[0];
    if (selected) onFileSelect(selected);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        handleFiles(e.dataTransfer.files);
      }}
      onClick={() => inputRef.current?.click()}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      className={`flex cursor-pointer flex-col items-center justify-center rounded-card border-2 border-dashed p-6 text-center transition-colors ${
        dragging
          ? 'border-primary-600 bg-primary-50 dark:bg-primary-600/10'
          : 'border-slate-300 hover:border-primary-500 dark:border-slate-700'
      }`}
    >
      <UploadCloud className="mb-2 h-8 w-8 text-primary-600" aria-hidden="true" />
      <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{label}</p>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        {file ? `Selected: ${file.name} (${Math.ceil(file.size / 1024)} KB)` : `Accepted: ${accept} (max 5 MB)`}
      </p>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        aria-label={label}
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />
    </div>
  );
}
