import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Plus, Trash2, Upload } from 'lucide-react';
import React, { useState } from 'react';
import { ApiError, downloadFile } from '../../api/client';
import { questionsApi } from '../../api/endpoints';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { FileDrop } from '../../components/ui/FileDrop';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Pagination } from '../../components/ui/Pagination';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { Table } from '../../components/ui/Table';
import { useToast } from '../../components/ui/Toast';
import { Difficulty, QuestionImportSummary, QuestionItem, QuestionOption, QuestionType } from '../../types/api';

const OPTION_KEYS: QuestionOption['key'][] = ['A', 'B', 'C', 'D', 'E', 'F'];

export function QuestionImportWizardModal({
  open,
  onClose,
  onImported
}: {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}) {
  const { pushToast } = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<QuestionImportSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const dryRunMut = useMutation({
    mutationFn: (f: File) => questionsApi.importFile(f, true),
    onSuccess: (res) => {
      setError(null);
      setPreview(res.data);
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : 'Preview failed');
    }
  });

  const confirmMut = useMutation({
    mutationFn: (f: File) => questionsApi.importFile(f, false),
    onSuccess: (res) => {
      pushToast('success', `Imported ${res.data.valid} question(s)`);
      setFile(null);
      setPreview(null);
      onImported();
      onClose();
    },
    onError: (err) => {
      pushToast('error', err instanceof ApiError ? err.message : 'Import failed');
    }
  });

  const downloadTemplate = (kind: 'json' | 'csv') => {
    const content =
      kind === 'json'
        ? JSON.stringify(
            [
              {
                subject: 'Cloud',
                topic: 'EC2',
                difficulty: 'EASY',
                type: 'SINGLE',
                text: 'Which AWS service provides virtual servers?',
                options: [
                  { key: 'A', text: 'S3' },
                  { key: 'B', text: 'EC2' }
                ],
                correct: ['B'],
                explanation: 'EC2 provides compute instances.'
              }
            ],
            null,
            2
          )
        : 'subject,topic,difficulty,type,text,optionA,optionB,optionC,optionD,optionE,optionF,correct,explanation\nCloud,EC2,EASY,SINGLE,"Which AWS service provides virtual servers?",S3,EC2,,,,,B,"EC2 provides compute instances."\n';

    const blob = new Blob([content], { type: kind === 'json' ? 'application/json' : 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `questions-template.${kind}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Modal open={open} onClose={onClose} title="Import Questions Wizard" maxWidthClass="max-w-2xl">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800">
          <span>Step 1: Download a template</span>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => downloadTemplate('json')}>
              JSON Template
            </Button>
            <Button variant="secondary" size="sm" onClick={() => downloadTemplate('csv')}>
              CSV Template
            </Button>
          </div>
        </div>

        <FileDrop
          accept=".json,.csv"
          label="Step 2: Drop or select a .json or .csv file"
          file={file}
          onFileSelect={(f) => {
            setFile(f);
            setPreview(null);
            dryRunMut.mutate(f);
          }}
        />

        {dryRunMut.isPending && <p className="text-sm text-slate-500">Validating file...</p>}
        {error && <p role="alert" className="text-sm text-danger-600">{error}</p>}

        {preview && (
          <div className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-700">
            <h3 className="text-sm font-semibold">Step 3: Dry-Run Preview</h3>
            <div className="flex flex-wrap gap-3 text-sm">
              <Badge tone="success">Valid: {preview.valid}</Badge>
              <Badge tone="danger">Invalid: {preview.invalid}</Badge>
              <Badge tone="warning">Duplicates: {preview.duplicates}</Badge>
            </div>
            {preview.errors.length > 0 && (
              <div className="max-h-40 overflow-y-auto rounded bg-slate-50 p-2 text-xs dark:bg-slate-800">
                {preview.errors.map((e, i) => (
                  <p key={i} className="text-danger-600 dark:text-red-300">
                    Row {e.row}: {e.message}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!file || !preview || preview.valid === 0}
            loading={confirmMut.isPending}
            onClick={() => file && confirmMut.mutate(file)}
          >
            Confirm Import ({preview?.valid ?? 0})
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function AdminQuestionsPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [subject, setSubject] = useState('');
  const [difficulty, setDifficulty] = useState('');

  const [importOpen, setImportOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<QuestionItem | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<QuestionItem | null>(null);

  // Form state for create/edit with live preview
  const [fSubject, setFSubject] = useState('');
  const [fTopic, setFTopic] = useState('');
  const [fDifficulty, setFDifficulty] = useState<Difficulty>('EASY');
  const [fType, setFType] = useState<QuestionType>('SINGLE');
  const [fText, setFText] = useState('');
  const [fOptions, setFOptions] = useState<QuestionOption[]>([
    { key: 'A', text: '' },
    { key: 'B', text: '' },
    { key: 'C', text: '' },
    { key: 'D', text: '' }
  ]);
  const [fCorrect, setFCorrect] = useState<string[]>(['A']);
  const [fExplanation, setFExplanation] = useState('');

  const listQuery = useQuery({
    queryKey: ['admin-questions', page, search, subject, difficulty],
    queryFn: () =>
      questionsApi.list({
        page,
        pageSize: 20,
        search: search || undefined,
        subject: subject || undefined,
        difficulty: difficulty || undefined
      })
  });

  const openEditor = (q?: QuestionItem) => {
    if (q) {
      setEditing(q);
      setFSubject(q.subject);
      setFTopic(q.topic);
      setFDifficulty(q.difficulty);
      setFType(q.type);
      setFText(q.text);
      setFOptions(q.options);
      setFCorrect(q.correct);
      setFExplanation(q.explanation);
    } else {
      setEditing(null);
      setFSubject('');
      setFTopic('');
      setFDifficulty('EASY');
      setFType('SINGLE');
      setFText('');
      setFOptions([
        { key: 'A', text: '' },
        { key: 'B', text: '' },
        { key: 'C', text: '' },
        { key: 'D', text: '' }
      ]);
      setFCorrect(['A']);
      setFExplanation('');
    }
    setEditorOpen(true);
  };

  const saveMut = useMutation({
    mutationFn: () => {
      const payload = {
        subject: fSubject,
        topic: fTopic,
        difficulty: fDifficulty,
        type: fType,
        text: fText,
        options: fOptions.filter((o) => o.text.trim().length > 0),
        correct: fCorrect,
        explanation: fExplanation
      };
      return editing ? questionsApi.update(editing.id, payload) : questionsApi.create(payload);
    },
    onSuccess: () => {
      pushToast('success', editing ? 'Question updated' : 'Question created');
      setEditorOpen(false);
      void qc.invalidateQueries({ queryKey: ['admin-questions'] });
    },
    onError: (err) => {
      pushToast('error', err instanceof ApiError ? err.message : 'Save failed');
    }
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => questionsApi.remove(id),
    onSuccess: () => {
      pushToast('success', 'Question deleted');
      setDeleteTarget(null);
      void qc.invalidateQueries({ queryKey: ['admin-questions'] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'Delete failed')
  });

  const rows = listQuery.data?.data || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Question Bank</h1>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => setImportOpen(true)}>
            <Upload className="h-4 w-4" />
            Import
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void downloadFile('/api/questions/export?format=json', 'questions.json')}
          >
            <Download className="h-4 w-4" />
            Export JSON
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void downloadFile('/api/questions/export?format=csv', 'questions.csv')}
          >
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
          <Button size="sm" onClick={() => openEditor()}>
            <Plus className="h-4 w-4" />
            Add Question
          </Button>
        </div>
      </div>

      <Card className="grid gap-3 sm:grid-cols-3">
        <Input
          label="Search"
          placeholder="Search question text or topic..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <Input
          label="Subject"
          placeholder="Filter by subject"
          value={subject}
          onChange={(e) => {
            setSubject(e.target.value);
            setPage(1);
          }}
        />
        <Select
          label="Difficulty"
          value={difficulty}
          onChange={(e) => {
            setDifficulty(e.target.value);
            setPage(1);
          }}
          options={[
            { value: '', label: 'All difficulties' },
            { value: 'EASY', label: 'Easy' },
            { value: 'MEDIUM', label: 'Medium' },
            { value: 'HARD', label: 'Hard' }
          ]}
        />
      </Card>

      {listQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : listQuery.isError ? (
        <Card>
          <p className="text-sm text-danger-600">Failed to load questions.</p>
        </Card>
      ) : rows.length === 0 ? (
        <EmptyState title="No questions found" description="Add questions manually or import a JSON/CSV file." />
      ) : (
        <>
          <Table
            rows={rows}
            columns={[
              {
                key: 'text',
                header: 'Question',
                render: (q) => (
                  <div>
                    <p className="line-clamp-2 font-medium">{q.text}</p>
                    <p className="text-xs text-slate-500">
                      {q.subject} · {q.topic} · v{q.version}
                    </p>
                  </div>
                )
              },
              { key: 'type', header: 'Type', render: (q) => <Badge>{q.type}</Badge> },
              {
                key: 'difficulty',
                header: 'Difficulty',
                render: (q) => (
                  <Badge tone={q.difficulty === 'HARD' ? 'danger' : q.difficulty === 'MEDIUM' ? 'warning' : 'success'}>
                    {q.difficulty}
                  </Badge>
                )
              },
              { key: 'correct', header: 'Answer', render: (q) => q.correct.join(', ') },
              {
                key: 'actions',
                header: 'Actions',
                render: (q) => (
                  <div className="flex gap-2">
                    <Button variant="secondary" size="sm" onClick={() => openEditor(q)}>
                      Edit
                    </Button>
                    <Button variant="ghost" size="sm" aria-label="Delete question" onClick={() => setDeleteTarget(q)}>
                      <Trash2 className="h-4 w-4 text-danger-600" />
                    </Button>
                  </div>
                )
              }
            ]}
          />
          <Pagination
            page={page}
            pageSize={20}
            total={listQuery.data?.meta.total || 0}
            onPageChange={setPage}
          />
        </>
      )}

      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editing ? 'Edit Question' : 'Create Question'}
        maxWidthClass="max-w-3xl"
      >
        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-3">
            <Input label="Subject" value={fSubject} onChange={(e) => setFSubject(e.target.value)} />
            <Input label="Topic" value={fTopic} onChange={(e) => setFTopic(e.target.value)} />
            <div className="grid grid-cols-2 gap-3">
              <Select
                label="Difficulty"
                value={fDifficulty}
                onChange={(e) => setFDifficulty(e.target.value as Difficulty)}
                options={[
                  { value: 'EASY', label: 'Easy' },
                  { value: 'MEDIUM', label: 'Medium' },
                  { value: 'HARD', label: 'Hard' }
                ]}
              />
              <Select
                label="Type"
                value={fType}
                onChange={(e) => setFType(e.target.value as QuestionType)}
                options={[
                  { value: 'SINGLE', label: 'Single' },
                  { value: 'MULTIPLE', label: 'Multiple' }
                ]}
              />
            </div>
            <div className="space-y-1">
              <label className="block text-sm font-medium">Question text</label>
              <textarea
                rows={3}
                value={fText}
                onChange={(e) => setFText(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white p-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium">Options (check correct answers)</p>
              {fOptions.map((opt, idx) => (
                <div key={opt.key} className="flex items-center gap-2">
                  <input
                    type={fType === 'SINGLE' ? 'radio' : 'checkbox'}
                    name="correct-key"
                    checked={fCorrect.includes(opt.key)}
                    onChange={() => {
                      if (fType === 'SINGLE') setFCorrect([opt.key]);
                      else {
                        setFCorrect((prev) =>
                          prev.includes(opt.key) ? prev.filter((k) => k !== opt.key) : [...prev, opt.key]
                        );
                      }
                    }}
                  />
                  <span className="w-5 text-xs font-bold">{opt.key}</span>
                  <input
                    value={opt.text}
                    onChange={(e) =>
                      setFOptions((prev) =>
                        prev.map((o, i) => (i === idx ? { ...o, text: e.target.value } : o))
                      )
                    }
                    className="flex-1 rounded-lg border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
              ))}
              {fOptions.length < 6 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setFOptions((prev) => [...prev, { key: OPTION_KEYS[prev.length], text: '' }])
                  }
                >
                  + Add option
                </Button>
              )}
            </div>
            <Input
              label="Explanation"
              value={fExplanation}
              onChange={(e) => setFExplanation(e.target.value)}
            />
          </div>

          <div className="space-y-3 rounded-lg bg-slate-50 p-4 dark:bg-slate-800/60">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Live Student Preview</p>
            <p className="text-sm font-medium">{fText || 'Your question text will appear here...'}</p>
            <div className="space-y-2">
              {fOptions
                .filter((o) => o.text.trim())
                .map((o) => (
                  <div
                    key={o.key}
                    className={`rounded-lg border p-2.5 text-sm ${
                      fCorrect.includes(o.key)
                        ? 'border-success-600 bg-success-50 dark:bg-success-600/20'
                        : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'
                    }`}
                  >
                    <strong>{o.key}.</strong> {o.text}
                  </div>
                ))}
            </div>
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setEditorOpen(false)}>
            Cancel
          </Button>
          <Button loading={saveMut.isPending} onClick={() => saveMut.mutate()}>
            {editing ? 'Save Changes' : 'Create Question'}
          </Button>
        </div>
      </Modal>

      <QuestionImportWizardModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => void qc.invalidateQueries({ queryKey: ['admin-questions'] })}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete question?"
        description="This soft-deletes the question from the bank. Past exam attempts will not be altered."
        confirmLabel="Delete"
        confirmVariant="danger"
        loading={deleteMut.isPending}
        onConfirm={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
