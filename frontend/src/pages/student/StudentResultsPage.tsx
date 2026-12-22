import { useQuery } from '@tanstack/react-query';
import React from 'react';
import { Link } from 'react-router-dom';
import { resultsApi } from '../../api/endpoints';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Skeleton } from '../../components/ui/Skeleton';
import { Table } from '../../components/ui/Table';
import { formatIST } from '../../utils/time';

export function StudentResultsPage() {
  const query = useQuery({ queryKey: ['student-results'], queryFn: () => resultsApi.listMine() });

  if (query.isLoading) return <Skeleton className="h-64 w-full" />;
  if (query.isError) {
    return (
      <Card>
        <p className="text-sm text-danger-600">Failed to load results.</p>
      </Card>
    );
  }

  const results = query.data?.data || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">My Results</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Results appear here after your instructor publishes them.
        </p>
      </div>

      {results.length === 0 ? (
        <EmptyState
          title="No published results yet"
          description="Completed exams will appear here once results are released."
        />
      ) : (
        <Table
          rows={results}
          columns={[
            { key: 'title', header: 'Exam', render: (r) => <span className="font-medium">{r.examTitle}</span> },
            {
              key: 'score',
              header: 'Score',
              render: (r) => `${r.score} / ${r.maxScore} (${r.percentage}%)`
            },
            {
              key: 'status',
              header: 'Outcome',
              render: (r) => <Badge tone={r.passed ? 'success' : 'danger'}>{r.passed ? 'PASS' : 'FAIL'}</Badge>
            },
            { key: 'submitted', header: 'Submitted', render: (r) => formatIST(r.submittedAt) },
            {
              key: 'action',
              header: '',
              render: (r) => (
                <Link to={`/student/results/${r.attemptId}`}>
                  <Button variant="secondary" size="sm">
                    Review Answers
                  </Button>
                </Link>
              )
            }
          ]}
        />
      )}
    </div>
  );
}
