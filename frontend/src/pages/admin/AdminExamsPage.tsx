import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, Plus } from 'lucide-react';
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { examsApi } from '../../api/endpoints';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Skeleton } from '../../components/ui/Skeleton';
import { Table } from '../../components/ui/Table';
import { useToast } from '../../components/ui/Toast';
import { ExamItem } from '../../types/api';
import { formatIST, isoToIstInputValue, istInputValueToIso } from '../../utils/time';

export function AdminExamsPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const [extendTarget, setExtendTarget] = useState<ExamItem | null>(null);
  const [newEndsAtLocal, setNewEndsAtLocal] = useState('');

  const examsQ = useQuery({ queryKey: ['admin-exams'], queryFn: () => examsApi.listAdmin({ page: 1, pageSize: 50 }) });

  const closeMut = useMutation({
    mutationFn: (id: string) => examsApi.close(id),
    onSuccess: () => {
      pushToast('success', 'Exam closed');
      void qc.invalidateQueries({ queryKey: ['admin-exams'] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'Failed to close exam')
  });

  const extendMut = useMutation({
    mutationFn: (exam: ExamItem) =>
      examsApi.update(exam.id, {
        title: exam.title,
        instructions: exam.instructions,
        durationMinutes: exam.durationMinutes,
        startsAt: exam.startsAt,
        endsAt: istInputValueToIso(newEndsAtLocal),
        marksPerQuestion: exam.marksPerQuestion,
        negativeMarks: exam.negativeMarks,
        passPercentage: exam.passPercentage,
        shuffleQuestions: exam.shuffleQuestions,
        shuffleOptions: exam.shuffleOptions,
        showResultToStudent: exam.showResultToStudent
      }),
    onSuccess: () => {
      pushToast('success', 'Exam end time extended');
      setExtendTarget(null);
      void qc.invalidateQueries({ queryKey: ['admin-exams'] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'Failed to extend end time')
  });

  if (examsQ.isLoading) return <Skeleton className="h-64 w-full" />;
  const exams = examsQ.data?.data || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Exams</h1>
        <Link to="/admin/exams/new">
          <Button>
            <Plus className="h-4 w-4" />
            New Exam
          </Button>
        </Link>
      </div>

      {exams.length === 0 ? (
        <EmptyState title="No exams yet" description="Create an exam to assign questions and students." />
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
            { key: 'starts', header: 'Starts (IST)', render: (e) => formatIST(e.startsAt) },
            { key: 'ends', header: 'Ends (IST)', render: (e) => formatIST(e.endsAt) },
            {
              key: 'actions',
              header: 'Actions',
              render: (e) => (
                <div className="flex flex-wrap gap-2">
                  <Link to={`/admin/exams/${e.id}/edit`}>
                    <Button variant="secondary" size="sm">
                      Configure
                    </Button>
                  </Link>
                  {e.status === 'PUBLISHED' && (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setExtendTarget(e);
                          setNewEndsAtLocal(isoToIstInputValue(e.endsAt));
                        }}
                      >
                        <Clock className="h-3.5 w-3.5" />
                        Extend End
                      </Button>
                      <Button variant="danger" size="sm" onClick={() => closeMut.mutate(e.id)}>
                        Close
                      </Button>
                    </>
                  )}
                </div>
              )
            }
          ]}
        />
      )}

      <Modal
        open={Boolean(extendTarget)}
        onClose={() => setExtendTarget(null)}
        title="Extend Exam End Time"
      >
        <div className="space-y-4">
          <Input
            label="New End Time (Asia/Kolkata IST)"
            type="datetime-local"
            value={newEndsAtLocal}
            onChange={(e) => setNewEndsAtLocal(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setExtendTarget(null)}>
              Cancel
            </Button>
            <Button
              loading={extendMut.isPending}
              onClick={() => extendTarget && extendMut.mutate(extendTarget)}
            >
              Save Extension
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
