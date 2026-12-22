import { useQuery } from '@tanstack/react-query';
import React from 'react';
import { Link } from 'react-router-dom';
import { examsApi, questionsApi, usersApi } from '../../api/endpoints';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Skeleton } from '../../components/ui/Skeleton';
import { Table } from '../../components/ui/Table';
import { formatIST } from '../../utils/time';

export function AdminDashboardPage() {
  const examsQ = useQuery({ queryKey: ['admin-dash-exams'], queryFn: () => examsApi.listAdmin({ page: 1, pageSize: 5 }) });
  const questionsQ = useQuery({ queryKey: ['admin-dash-questions'], queryFn: () => questionsApi.list({ page: 1, pageSize: 1 }) });
  const studentsQ = useQuery({ queryKey: ['admin-dash-students'], queryFn: () => usersApi.list({ page: 1, pageSize: 1, role: 'STUDENT' }) });

  if (examsQ.isLoading || questionsQ.isLoading || studentsQ.isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
        <Skeleton className="h-64" />
      </div>
    );
  }

  const exams = examsQ.data?.data || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Admin Dashboard</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">Overview of your exam portal.</p>
        </div>
        <Link to="/admin/exams/new">
          <Button>Create Exam</Button>
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <p className="text-xs font-medium text-slate-500">Total Exams</p>
          <p className="mt-1 text-3xl font-bold">{examsQ.data?.meta.total ?? 0}</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500">Question Bank</p>
          <p className="mt-1 text-3xl font-bold">{questionsQ.data?.meta.total ?? 0}</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500">Registered Students</p>
          <p className="mt-1 text-3xl font-bold">{studentsQ.data?.meta.total ?? 0}</p>
        </Card>
      </div>

      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Recent Exams</h2>
        {exams.length === 0 ? (
          <EmptyState title="No exams created yet" description="Create your first exam using the step-by-step builder." />
        ) : (
          <Table
            rows={exams}
            columns={[
              { key: 'title', header: 'Title', render: (e) => <span className="font-medium">{e.title}</span> },
              {
                key: 'status',
                header: 'Status',
                render: (e) => (
                  <Badge tone={e.status === 'PUBLISHED' ? 'success' : e.status === 'CLOSED' ? 'neutral' : 'warning'}>
                    {e.status}
                  </Badge>
                )
              },
              { key: 'window', header: 'Starts (IST)', render: (e) => formatIST(e.startsAt) },
              { key: 'duration', header: 'Duration', render: (e) => `${e.durationMinutes} min` }
            ]}
          />
        )}
      </div>
    </div>
  );
}
