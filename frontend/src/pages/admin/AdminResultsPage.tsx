import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Download, RefreshCcw, Send } from 'lucide-react';
import React, { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ApiError, downloadFile } from '../../api/client';
import { examsApi, resultsApi } from '../../api/endpoints';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { Table } from '../../components/ui/Table';
import { useToast } from '../../components/ui/Toast';
import { formatIST } from '../../utils/time';

export function AdminResultsPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const [selectedExamId, setSelectedExamId] = useState('');
  const [regradeConfirmOpen, setRegradeConfirmOpen] = useState(false);

  const examsQ = useQuery({ queryKey: ['results-exams'], queryFn: () => examsApi.listAdmin({ page: 1, pageSize: 100 }) });
  const summaryQ = useQuery({
    queryKey: ['results-summary', selectedExamId],
    queryFn: () => resultsApi.summary(selectedExamId),
    enabled: Boolean(selectedExamId)
  });

  const publishMut = useMutation({
    mutationFn: () => resultsApi.publish(selectedExamId),
    onSuccess: (res) => {
      pushToast('success', `Published results for ${res.data.publishedCount} attempt(s)`);
      void qc.invalidateQueries({ queryKey: ['results-summary', selectedExamId] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'Publish failed')
  });

  const regradeMut = useMutation({
    mutationFn: () => resultsApi.regrade(selectedExamId),
    onSuccess: (res) => {
      pushToast('success', `Regraded ${res.data.affectedAttempts} attempt(s); ${res.data.changedScores} score(s) changed`);
      setRegradeConfirmOpen(false);
      void qc.invalidateQueries({ queryKey: ['results-summary', selectedExamId] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'Regrade failed')
  });

  const summary = summaryQ.data?.data;

  // Build score distribution buckets for Recharts
  const chartData = summary
    ? [
        { bucket: '0-25%', count: summary.rankList.filter((r) => r.percentage < 25).length },
        { bucket: '25-50%', count: summary.rankList.filter((r) => r.percentage >= 25 && r.percentage < 50).length },
        { bucket: '50-75%', count: summary.rankList.filter((r) => r.percentage >= 50 && r.percentage < 75).length },
        { bucket: '75-100%', count: summary.rankList.filter((r) => r.percentage >= 75).length }
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Results & Analytics</h1>
          <p className="text-sm text-slate-500">Review scores, publish results, regrade, and export reports.</p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <Button
            variant="secondary"
            onClick={() => void downloadFile('/api/results/export-all', 'exam-portal-archive.zip')}
          >
            <Archive className="h-4 w-4" />
            Download full archive
          </Button>
          <span className="text-xs font-medium text-warning-700 dark:text-amber-300">
            Do this before shutting down the server
          </span>
        </div>
      </div>

      <Card className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-[260px] flex-1">
          <Select
            label="Select Exam"
            value={selectedExamId}
            onChange={(e) => setSelectedExamId(e.target.value)}
            options={[
              { value: '', label: 'Choose an exam...' },
              ...(examsQ.data?.data || []).map((e) => ({ value: e.id, label: e.title }))
            ]}
          />
        </div>
        {selectedExamId && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" loading={publishMut.isPending} onClick={() => publishMut.mutate()}>
              <Send className="h-4 w-4" />
              Publish Results
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setRegradeConfirmOpen(true)}>
              <RefreshCcw className="h-4 w-4" />
              Regrade
            </Button>
            {(['csv', 'xlsx', 'pdf'] as const).map((fmt) => (
              <Button
                key={fmt}
                variant="secondary"
                size="sm"
                onClick={() =>
                  void downloadFile(
                    `/api/results/export?examId=${encodeURIComponent(selectedExamId)}&format=${fmt}`,
                    `results-${selectedExamId}.${fmt}`
                  )
                }
              >
                <Download className="h-4 w-4" />
                {fmt.toUpperCase()}
              </Button>
            ))}
          </div>
        )}
      </Card>

      {selectedExamId && summaryQ.isLoading && <Skeleton className="h-72 w-full" />}

      {selectedExamId && summary && summary.attempted === 0 && (
        <EmptyState title="No scored attempts yet" description="Submitted attempts are scored automatically within 10 seconds." />
      )}

      {selectedExamId && summary && summary.attempted > 0 && (
        <>
          <div className="grid gap-4 sm:grid-cols-5">
            <Card>
              <p className="text-xs text-slate-500">Attempted</p>
              <p className="mt-1 text-2xl font-bold">{summary.attempted}</p>
            </Card>
            <Card>
              <p className="text-xs text-slate-500">Average</p>
              <p className="mt-1 text-2xl font-bold">{summary.average}</p>
            </Card>
            <Card>
              <p className="text-xs text-slate-500">Highest</p>
              <p className="mt-1 text-2xl font-bold text-success-600">{summary.highest}</p>
            </Card>
            <Card>
              <p className="text-xs text-slate-500">Lowest</p>
              <p className="mt-1 text-2xl font-bold text-danger-600">{summary.lowest}</p>
            </Card>
            <Card>
              <p className="text-xs text-slate-500">Passed</p>
              <p className="mt-1 text-2xl font-bold">
                {summary.passCount} ({summary.passRate}%)
              </p>
            </Card>
          </div>

          <Card className="space-y-3">
            <h2 className="text-base font-semibold">Score Distribution</h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="bucket" />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#4F46E5" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <div className="space-y-3">
            <h2 className="text-base font-semibold">Per-Question Analysis</h2>
            <Table
              rows={summary.perQuestion.map((q) => ({ ...q, id: q.questionId }))}
              columns={[
                { key: 'text', header: 'Question', render: (q) => <span className="font-medium">{q.text}</span> },
                { key: 'correct', header: 'Correct', render: (q) => q.correctCount },
                { key: 'wrong', header: 'Wrong', render: (q) => q.wrongCount },
                { key: 'unanswered', header: 'Unanswered', render: (q) => q.unansweredCount },
                { key: 'pct', header: 'Accuracy', render: (q) => `${q.correctPercentage}%` }
              ]}
            />
          </div>

          <div className="space-y-3">
            <h2 className="text-base font-semibold">Rank List</h2>
            <Table
              rows={summary.rankList.map((r) => ({ ...r, id: r.attemptId }))}
              columns={[
                { key: 'rank', header: 'Rank', render: (r) => `#${r.rank}` },
                { key: 'student', header: 'Student', render: (r) => `${r.studentName} (${r.studentEmail})` },
                { key: 'score', header: 'Score', render: (r) => `${r.score} / ${r.maxScore} (${r.percentage}%)` },
                {
                  key: 'passed',
                  header: 'Status',
                  render: (r) => <Badge tone={r.passed ? 'success' : 'danger'}>{r.passed ? 'PASS' : 'FAIL'}</Badge>
                },
                { key: 'submitted', header: 'Submitted (IST)', render: (r) => formatIST(r.submittedAt) }
              ]}
            />
          </div>
        </>
      )}

      <ConfirmDialog
        open={regradeConfirmOpen}
        title="Regrade exam?"
        description="Regrading fetches the latest answer keys from the question bank, recalculates all student scores for this exam, and records an audit log entry."
        confirmLabel="Confirm Regrade"
        loading={regradeMut.isPending}
        onConfirm={() => regradeMut.mutate()}
        onCancel={() => setRegradeConfirmOpen(false)}
      />
    </div>
  );
}
