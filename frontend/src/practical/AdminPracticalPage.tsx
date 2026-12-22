import { useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useEffect, useState } from 'react';
import { examsApi } from '../api/endpoints';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Select } from '../components/ui/Select';
import { useToast } from '../components/ui/Toast';
import { formatMb, practicalApi } from './api';

const EMPTY = ['', '', '', '', ''];

export function AdminPracticalPage() {
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const [examId, setExamId] = useState('');
  const [enabled, setEnabled] = useState(false);
  const [questions, setQuestions] = useState<string[]>(EMPTY);
  const [saving, setSaving] = useState(false);

  const exams = useQuery({
    queryKey: ['practical-exams'],
    queryFn: () => examsApi.listAdmin({ page: 1, pageSize: 100 })
  });
  const config = useQuery({
    queryKey: ['practical-config', examId],
    queryFn: () => practicalApi.getConfig(examId),
    enabled: Boolean(examId)
  });
  const submissions = useQuery({
    queryKey: ['practical-submissions', examId],
    queryFn: () => practicalApi.submissions(examId),
    enabled: Boolean(examId),
    refetchInterval: 15_000
  });

  useEffect(() => {
    const saved = config.data?.data;
    setEnabled(Boolean(saved?.enabled));
    setQuestions(saved?.questions.length ? saved.questions : EMPTY);
  }, [config.data]);

  const fail = (err: unknown) => pushToast('error', err instanceof Error ? err.message : 'Request failed');

  const save = async () => {
    setSaving(true);
    try {
      const saved = await practicalApi.saveConfig(examId, { enabled, questions });
      queryClient.setQueryData(['practical-config', examId], saved);
      pushToast('success', 'Practical questions saved');
    } catch (err) {
      fail(err);
    } finally {
      setSaving(false);
    }
  };

  const openVideo = async (attemptId: string, download: boolean) => {
    // Open the tab during the click so pop-up blockers allow it.
    const tab = download ? null : window.open('', '_blank');
    if (tab) tab.opener = null;
    try {
      const { url } = (await practicalApi.videoUrl(attemptId, download)).data;
      if (tab) tab.location.href = url;
      else window.location.href = url;
    } catch (err) {
      tab?.close();
      fail(err);
    }
  };

  const rows = submissions.data?.data || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Practical Question</h1>
        <p className="text-sm text-slate-500">
          Each student gets one of the five questions at random and answers it with a video.
        </p>
      </div>

      <Card className="space-y-4">
        <Select
          id="practical-exam"
          label="Exam"
          value={examId}
          onChange={(e) => setExamId(e.target.value)}
          options={[
            { value: '', label: 'Select an exam' },
            ...(exams.data?.data || []).map((e) => ({ value: e.id, label: `${e.title} (${e.status})` }))
          ]}
        />

        {examId && config.isError && <p className="text-sm text-danger-600">Could not load this exam's settings.</p>}

        {examId && config.isSuccess && (
          <>
            <label className="flex items-center gap-2 text-sm text-slate-800 dark:text-slate-100">
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
              Add the practical video question to this exam
            </label>
            {questions.map((text, i) => (
              <label key={i} className="block space-y-1.5 text-sm font-medium text-slate-700 dark:text-slate-200">
                Practical question {i + 1}
                <textarea
                  rows={3}
                  value={text}
                  onChange={(e) => setQuestions((q) => q.map((v, j) => (j === i ? e.target.value : v)))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
            ))}
            <Button loading={saving} disabled={questions.some((q) => !q.trim())} onClick={() => void save()}>
              Save
            </Button>
          </>
        )}
      </Card>

      {examId && (
        <Card className="space-y-3 overflow-x-auto">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Submissions ({rows.filter((r) => r.fileName).length} of {rows.length} uploaded)
          </h2>
          {rows.length === 0 ? (
            <p className="text-sm text-slate-500">No student has received a practical question yet.</p>
          ) : (
            <table className="w-full text-left text-sm text-slate-800 dark:text-slate-100">
              <thead className="text-xs text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Student</th>
                  <th className="py-2 pr-4">Question</th>
                  <th className="py-2 pr-4">Video</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.attemptId} className="border-t border-slate-200 dark:border-slate-800">
                    <td className="py-3 pr-4">
                      {r.studentName}
                      <span className="block text-xs text-slate-500">{r.studentEmail}</span>
                    </td>
                    <td className="py-3 pr-4" title={r.questionText}>
                      No. {r.questionNumber}
                    </td>
                    <td className="py-3 pr-4">
                      {r.fileName ? (
                        <>
                          {r.fileName}
                          <span className="block text-xs text-slate-500">
                            {formatMb(r.fileSize!)}, {new Date(r.uploadedAt!).toLocaleString()}
                          </span>
                        </>
                      ) : (
                        <Badge tone="warning">Not uploaded</Badge>
                      )}
                    </td>
                    <td className="py-3">
                      {r.fileName && (
                        <div className="flex gap-2">
                          <Button size="sm" onClick={() => void openVideo(r.attemptId, false)}>
                            Watch
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => void openVideo(r.attemptId, true)}>
                            Download
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}
    </div>
  );
}
