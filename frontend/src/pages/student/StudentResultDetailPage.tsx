import { useQuery } from '@tanstack/react-query';
import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { resultsApi } from '../../api/endpoints';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Skeleton } from '../../components/ui/Skeleton';
import { formatIST } from '../../utils/time';

export function StudentResultDetailPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const query = useQuery({
    queryKey: ['student-result-detail', attemptId],
    queryFn: () => resultsApi.getMineDetail(attemptId!),
    enabled: Boolean(attemptId)
  });

  if (query.isLoading) return <Skeleton className="h-80 w-full" />;
  if (query.isError || !query.data) {
    return (
      <Card className="space-y-3">
        <p className="text-sm text-danger-600">
          This result is not available yet or you do not have access to view it.
        </p>
        <Link to="/student/results">
          <Button variant="secondary">Back to Results</Button>
        </Link>
      </Card>
    );
  }

  const res = query.data.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{res.examTitle}</h1>
          <p className="text-sm text-slate-500">Submitted {formatIST(res.submittedAt)}</p>
        </div>
        <Link to="/student/results">
          <Button variant="secondary">Back to Results</Button>
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <Card>
          <p className="text-xs text-slate-500">Score</p>
          <p className="mt-1 text-2xl font-bold">{res.score} / {res.maxScore}</p>
        </Card>
        <Card>
          <p className="text-xs text-slate-500">Percentage</p>
          <p className="mt-1 text-2xl font-bold">{res.percentage}%</p>
        </Card>
        <Card>
          <p className="text-xs text-slate-500">Breakdown</p>
          <p className="mt-1 text-sm font-semibold">
            {res.correctCount} correct · {res.wrongCount} wrong · {res.unansweredCount} skipped
          </p>
        </Card>
        <Card>
          <p className="text-xs text-slate-500">Outcome</p>
          <div className="mt-2">
            <Badge tone={res.passed ? 'success' : 'danger'}>{res.passed ? 'PASSED' : 'FAILED'}</Badge>
          </div>
        </Card>
      </div>

      <div className="space-y-4">
        <h2 className="text-lg font-semibold">Answer Review</h2>
        {res.details.map((d, idx) => (
          <Card key={d.questionId} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium text-slate-900 dark:text-slate-100">
                {idx + 1}. {d.text}
              </p>
              <Badge
                tone={
                  d.status === 'CORRECT' ? 'success' : d.status === 'WRONG' ? 'danger' : 'neutral'
                }
              >
                {d.status} ({d.marksAwarded >= 0 ? `+${d.marksAwarded}` : d.marksAwarded})
              </Badge>
            </div>
            <div className="space-y-1 text-sm">
              <p>
                <span className="text-slate-500">Your answer:</span>{' '}
                <strong>{d.selected.length ? d.selected.join(', ') : 'Unanswered'}</strong>
              </p>
              <p>
                <span className="text-slate-500">Correct answer:</span>{' '}
                <strong className="text-success-700 dark:text-green-300">{d.correct.join(', ')}</strong>
              </p>
              {d.explanation && (
                <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  <strong>Explanation:</strong> {d.explanation}
                </p>
              )}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
