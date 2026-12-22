import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckSquare } from 'lucide-react';
import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { attemptsApi, examsApi } from '../../api/endpoints';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Skeleton } from '../../components/ui/Skeleton';
import { useToast } from '../../components/ui/Toast';
import { formatIST } from '../../utils/time';

export function ExamInstructionsPage() {
  const { examId } = useParams<{ examId: string }>();
  const navigate = useNavigate();
  const { pushToast } = useToast();
  const [agreed, setAgreed] = useState(false);

  const examQuery = useQuery({
    queryKey: ['exam-detail', examId],
    queryFn: () => examsApi.get(examId!),
    enabled: Boolean(examId)
  });

  const startMutation = useMutation({
    mutationFn: () => attemptsApi.startOrResume(examId!),
    onSuccess: (res) => {
      navigate(`/student/attempts/${res.data.id}`, { replace: true });
    },
    onError: (err) => {
      pushToast('error', err instanceof ApiError ? err.message : 'Unable to start exam');
    }
  });

  if (examQuery.isLoading) {
    return <Skeleton className="h-64 w-full" />;
  }

  if (examQuery.isError || !examQuery.data) {
    return (
      <Card>
        <p className="text-sm text-danger-600">Exam details could not be loaded.</p>
      </Card>
    );
  }

  const exam = examQuery.data.data;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Card className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{exam.title}</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Review the rules carefully before starting your attempt.
          </p>
        </div>

        <div className="grid gap-3 rounded-lg bg-slate-50 p-4 text-sm dark:bg-slate-800/60 sm:grid-cols-2">
          <div>
            <span className="text-slate-500 dark:text-slate-400">Duration:</span>{' '}
            <strong>{exam.durationMinutes} minutes</strong>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400">Window closes:</span>{' '}
            <strong>{formatIST(exam.endsAt)}</strong>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400">Marking:</span>{' '}
            <strong>+{exam.marksPerQuestion} correct / -{exam.negativeMarks} wrong</strong>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400">Passing score:</span>{' '}
            <strong>{exam.passPercentage}%</strong>
          </div>
        </div>

        <div className="space-y-2 text-sm text-slate-700 dark:text-slate-200">
          <h2 className="font-semibold">Instructions</h2>
          <p className="whitespace-pre-line">{exam.instructions || 'Answer each question carefully. No partial marks are awarded for multiple-choice questions.'}</p>
          <ul className="list-disc space-y-1 pl-5 text-slate-600 dark:text-slate-300">
            <li>The server clock controls the deadline; refreshing the page resumes your attempt without losing saved answers.</li>
            <li>Unanswered questions receive 0 marks. Multiple-select questions require an exact match.</li>
            <li>Your attempt will be auto-submitted automatically when the timer reaches 00:00.</li>
          </ul>
        </div>

        <div className="flex items-start gap-2 rounded-lg border border-warning-600/30 bg-warning-50 p-3 text-xs text-warning-700 dark:bg-warning-600/10 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Do not close your browser tab while submitting. If your connection drops, keep the page open so unsaved answers sync automatically.</span>
        </div>

        <label className="flex cursor-pointer items-center gap-3 text-sm font-medium text-slate-800 dark:text-slate-100">
          <input
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-primary-600"
          />
          <span>I have read the instructions and agree to start the exam.</span>
        </label>

        <div className="flex justify-end gap-3">
          <Button variant="secondary" onClick={() => navigate('/student')}>
            Back
          </Button>
          <Button
            disabled={!agreed}
            loading={startMutation.isPending}
            onClick={() => startMutation.mutate()}
          >
            <CheckSquare className="h-4 w-4" />
            Start Exam
          </Button>
        </div>
      </Card>
    </div>
  );
}
