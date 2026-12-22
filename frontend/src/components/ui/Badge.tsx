import React from 'react';

type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger';

const toneClasses: Record<Tone, string> = {
  neutral: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
  primary: 'bg-primary-50 text-primary-700 dark:bg-primary-600/20 dark:text-primary-100',
  success: 'bg-success-50 text-success-700 dark:bg-success-600/20 dark:text-green-200',
  warning: 'bg-warning-50 text-warning-700 dark:bg-warning-600/20 dark:text-amber-200',
  danger: 'bg-danger-50 text-danger-700 dark:bg-danger-600/20 dark:text-red-200'
};

export function Badge({
  tone = 'neutral',
  children,
  className = ''
}: {
  tone?: Tone;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${toneClasses[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
