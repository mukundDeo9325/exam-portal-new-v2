import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import React, { useState } from 'react';
import { attemptsApi, examsApi, usersApi } from '../../api/endpoints';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { Table } from '../../components/ui/Table';
import { formatIST } from '../../utils/time';

export function AdminLiveMonitorPage() {
  const [selectedExamId, setSelectedExamId] = useState('');

  const examsQ = useQuery({ queryKey: ['monitor-exams'], queryFn: () => examsApi.listAdmin({ page: 1, pageSize: 100 }) });
  const examDetailQ = useQuery({
    queryKey: ['monitor-exam-detail', selectedExamId],
    queryFn: () => examsApi.get(selectedExamId),
    enabled: Boolean(selectedExamId)
  });
  const studentsQ = useQuery({
    queryKey: ['monitor-students'],
    queryFn: () => usersApi.list({ page: 1, pageSize: 100, role: 'STUDENT' })
  });
  const attemptsQ = useQuery({
    queryKey: ['monitor-attempts', selectedExamId],
    queryFn: () => attemptsApi.listAdminMonitor(selectedExamId),
    enabled: Boolean(selectedExamId),
    refetchInterval: 15_000
  });

  const exams = examsQ.data?.data || [];
  const attempts = attemptsQ.data?.data || [];
  const assignedIds = examDetailQ.data?.data.studentIds || [];
  const studentMap = new Map((studentsQ.data?.data || []).map((s) => [s.id, s]));
  const attemptByStudent = new Map(attempts.map((a) => [a.studentId, a]));

  const rows = assignedIds.map((studentId) => {
    const att = attemptByStudent.get(studentId);
    const stu = studentMap.get(studentId);
    return {
      id: studentId,
      studentName: att?.studentName || stu?.name || studentId,
      studentEmail: att?.studentEmail || stu?.email || '—',
      status: att ? att.status : 'NOT_STARTED',
      progress: att ? `${att.answeredCount}/${att.totalQuestions}` : '—',
      startedAt: att?.startedAt || null,
      submittedAt: att?.submittedAt || null
    };
  });

  const notStarted = rows.filter((r) => r.status === 'NOT_STARTED').length;
  const inProgress = rows.filter((r) => r.status === 'IN_PROGRESS').length;
  const submitted = rows.filter((r) => r.status === 'SUBMITTED' || r.status === 'AUTO_SUBMITTED').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Live Monitor</h1>
          <p className="inline-flex items-center gap-1.5 text-xs text-slate-500">
            <RefreshCw className="h-3.5 w-3.5" /> Auto-refreshes every 15 seconds
          </p>
        </div>
      </div>

      <Card>
        <Select
          label="Select Exam"
          value={selectedExamId}
          onChange={(e) => setSelectedExamId(e.target.value)}
          options={[
            { value: '', label: 'Choose an exam...' },
            ...exams.map((e) => ({ value: e.id, label: `${e.title} (${e.status})` }))
          ]}
        />
      </Card>

      {selectedExamId && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <p className="text-xs text-slate-500">Not Started</p>
              <p className="mt-1 text-2xl font-bold">{notStarted}</p>
            </Card>
            <Card>
              <p className="text-xs text-slate-500">In Progress</p>
              <p className="mt-1 text-2xl font-bold text-warning-600">{inProgress}</p>
            </Card>
            <Card>
              <p className="text-xs text-slate-500">Submitted</p>
              <p className="mt-1 text-2xl font-bold text-success-600">{submitted}</p>
            </Card>
          </div>

          {attemptsQ.isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : rows.length === 0 ? (
            <EmptyState title="No assigned students" description="Assign students to this exam to monitor live progress." />
          ) : (
            <Table
              rows={rows}
              columns={[
                { key: 'name', header: 'Student', render: (r) => <span className="font-medium">{r.studentName}</span> },
                { key: 'email', header: 'Email', render: (r) => r.studentEmail },
                {
                  key: 'status',
                  header: 'Status',
                  render: (r) => (
                    <Badge
                      tone={
                        r.status === 'IN_PROGRESS'
                          ? 'warning'
                          : r.status === 'NOT_STARTED'
                          ? 'neutral'
                          : 'success'
                      }
                    >
                      {r.status}
                    </Badge>
                  )
                },
                { key: 'progress', header: 'Answered', render: (r) => r.progress },
                { key: 'started', header: 'Started (IST)', render: (r) => formatIST(r.startedAt) },
                { key: 'submitted', header: 'Submitted (IST)', render: (r) => formatIST(r.submittedAt) }
              ]}
            />
          )}
        </>
      )}
    </div>
  );
}
