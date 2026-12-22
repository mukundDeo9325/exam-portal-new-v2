import { useMutation, useQuery } from '@tanstack/react-query';
import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { examsApi, questionsApi, usersApi } from '../../api/endpoints';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { useToast } from '../../components/ui/Toast';
import { isoToIstInputValue, istInputValueToIso } from '../../utils/time';

const STEPS = ['Details', 'Questions', 'Students', 'Review & Publish'];

export function AdminExamBuilderPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { pushToast } = useToast();

  const [examId, setExamId] = useState<string | null>(id || null);
  const [step, setStep] = useState(0);

  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [startsAtLocal, setStartsAtLocal] = useState('');
  const [endsAtLocal, setEndsAtLocal] = useState('');
  const [marksPerQuestion, setMarksPerQuestion] = useState(1);
  const [negativeMarks, setNegativeMarks] = useState(0);
  const [passPercentage, setPassPercentage] = useState(40);
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [shuffleOptions, setShuffleOptions] = useState(true);
  const [showResultToStudent, setShowResultToStudent] = useState(true);

  const [selectedQuestions, setSelectedQuestions] = useState<string[]>([]);
  const [selectedStudents, setSelectedStudents] = useState<string[]>([]);

  const existingQ = useQuery({
    queryKey: ['admin-exam-edit', id],
    queryFn: () => examsApi.get(id!),
    enabled: Boolean(id)
  });

  const questionsQ = useQuery({
    queryKey: ['builder-questions'],
    queryFn: () => questionsApi.list({ page: 1, pageSize: 100 })
  });

  const studentsQ = useQuery({
    queryKey: ['builder-students'],
    queryFn: () => usersApi.list({ page: 1, pageSize: 100, role: 'STUDENT' })
  });

  useEffect(() => {
    const e = existingQ.data?.data;
    if (!e) return;
    setExamId(e.id);
    setTitle(e.title);
    setInstructions(e.instructions);
    setDurationMinutes(e.durationMinutes);
    setStartsAtLocal(isoToIstInputValue(e.startsAt));
    setEndsAtLocal(isoToIstInputValue(e.endsAt));
    setMarksPerQuestion(e.marksPerQuestion);
    setNegativeMarks(e.negativeMarks);
    setPassPercentage(e.passPercentage);
    setShuffleQuestions(e.shuffleQuestions);
    setShuffleOptions(e.shuffleOptions);
    setShowResultToStudent(e.showResultToStudent);
    setSelectedQuestions(e.questionIds || []);
    setSelectedStudents(e.studentIds || []);
  }, [existingQ.data]);

  const saveDetailsMut = useMutation({
    mutationFn: () => {
      const payload = {
        title,
        instructions,
        durationMinutes: Number(durationMinutes),
        startsAt: istInputValueToIso(startsAtLocal),
        endsAt: istInputValueToIso(endsAtLocal),
        marksPerQuestion: Number(marksPerQuestion),
        negativeMarks: Number(negativeMarks),
        passPercentage: Number(passPercentage),
        shuffleQuestions,
        shuffleOptions,
        showResultToStudent
      };
      return examId ? examsApi.update(examId, payload) : examsApi.create(payload);
    },
    onSuccess: (res) => {
      setExamId(res.data.id);
      setStep(1);
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'Failed to save details')
  });

  const saveQuestionsMut = useMutation({
    mutationFn: () => examsApi.setQuestions(examId!, selectedQuestions),
    onSuccess: () => setStep(2),
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'Failed to save questions')
  });

  const saveStudentsMut = useMutation({
    mutationFn: () => examsApi.setAssignments(examId!, selectedStudents),
    onSuccess: () => setStep(3),
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'Failed to save assignments')
  });

  const publishMut = useMutation({
    mutationFn: () => examsApi.publish(examId!),
    onSuccess: () => {
      pushToast('success', 'Exam published successfully');
      navigate('/admin/exams');
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'Publish failed')
  });

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <h1 className="text-2xl font-bold">{examId ? 'Configure Exam' : 'Create Exam'}</h1>

      <ol className="grid grid-cols-4 gap-2">
        {STEPS.map((label, idx) => (
          <li
            key={label}
            className={`rounded-lg px-3 py-2 text-center text-xs font-semibold ${
              idx === step
                ? 'bg-primary-600 text-white'
                : idx < step
                ? 'bg-success-50 text-success-700 dark:bg-success-600/20 dark:text-green-200'
                : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            {idx + 1}. {label}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <Card className="space-y-4">
          <Input label="Exam Title" value={title} onChange={(e) => setTitle(e.target.value)} />
          <div className="space-y-1">
            <label className="block text-sm font-medium">Instructions</label>
            <textarea
              rows={3}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              className="w-full rounded-lg border border-slate-300 p-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Starts At (IST)"
              type="datetime-local"
              value={startsAtLocal}
              onChange={(e) => setStartsAtLocal(e.target.value)}
            />
            <Input
              label="Ends At (IST)"
              type="datetime-local"
              value={endsAtLocal}
              onChange={(e) => setEndsAtLocal(e.target.value)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-4">
            <Input
              label="Duration (min)"
              type="number"
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
            />
            <Input
              label="Marks / Question"
              type="number"
              step="0.25"
              value={marksPerQuestion}
              onChange={(e) => setMarksPerQuestion(Number(e.target.value))}
            />
            <Input
              label="Negative Marks"
              type="number"
              step="0.25"
              value={negativeMarks}
              onChange={(e) => setNegativeMarks(Number(e.target.value))}
            />
            <Input
              label="Pass %"
              type="number"
              value={passPercentage}
              onChange={(e) => setPassPercentage(Number(e.target.value))}
            />
          </div>
          <div className="flex flex-wrap gap-6 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={shuffleQuestions} onChange={(e) => setShuffleQuestions(e.target.checked)} />
              Shuffle questions
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={shuffleOptions} onChange={(e) => setShuffleOptions(e.target.checked)} />
              Shuffle options
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={showResultToStudent}
                onChange={(e) => setShowResultToStudent(e.target.checked)}
              />
              Show result to student when published
            </label>
          </div>
          <div className="flex justify-end">
            <Button loading={saveDetailsMut.isPending} onClick={() => saveDetailsMut.mutate()}>
              Save & Next: Questions
            </Button>
          </div>
        </Card>
      )}

      {step === 1 && (
        <Card className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Select questions ({selectedQuestions.length} selected)
          </p>
          <div className="max-h-96 space-y-2 overflow-y-auto">
            {(questionsQ.data?.data || []).map((q) => {
              const checked = selectedQuestions.includes(q.id);
              return (
                <label
                  key={q.id}
                  className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setSelectedQuestions((prev) =>
                        prev.includes(q.id) ? prev.filter((x) => x !== q.id) : [...prev, q.id]
                      )
                    }
                    className="mt-1"
                  />
                  <div>
                    <p className="font-medium">{q.text}</p>
                    <p className="text-xs text-slate-500">
                      {q.subject} · {q.topic} · {q.difficulty} · {q.type}
                    </p>
                  </div>
                </label>
              );
            })}
          </div>
          <div className="flex justify-between">
            <Button variant="secondary" onClick={() => setStep(0)}>
              Back
            </Button>
            <Button loading={saveQuestionsMut.isPending} onClick={() => saveQuestionsMut.mutate()}>
              Save & Next: Students
            </Button>
          </div>
        </Card>
      )}

      {step === 2 && (
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Assign students ({selectedStudents.length} selected)
            </p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setSelectedStudents((studentsQ.data?.data || []).map((s) => s.id))}
            >
              Select All
            </Button>
          </div>
          <div className="max-h-96 space-y-2 overflow-y-auto">
            {(studentsQ.data?.data || []).map((s) => {
              const checked = selectedStudents.includes(s.id);
              return (
                <label
                  key={s.id}
                  className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setSelectedStudents((prev) =>
                        prev.includes(s.id) ? prev.filter((x) => x !== s.id) : [...prev, s.id]
                      )
                    }
                  />
                  <span className="font-medium">{s.name}</span>
                  <span className="text-xs text-slate-500">{s.email}</span>
                </label>
              );
            })}
          </div>
          <div className="flex justify-between">
            <Button variant="secondary" onClick={() => setStep(1)}>
              Back
            </Button>
            <Button loading={saveStudentsMut.isPending} onClick={() => saveStudentsMut.mutate()}>
              Save & Next: Review
            </Button>
          </div>
        </Card>
      )}

      {step === 3 && (
        <Card className="space-y-4">
          <h2 className="text-lg font-semibold">Review & Publish</h2>
          <ul className="space-y-1 text-sm text-slate-700 dark:text-slate-200">
            <li>Title: <strong>{title}</strong></li>
            <li>Duration: <strong>{durationMinutes} min</strong></li>
            <li>Questions assigned: <strong>{selectedQuestions.length}</strong></li>
            <li>Students assigned: <strong>{selectedStudents.length}</strong></li>
          </ul>
          <div className="flex justify-between">
            <Button variant="secondary" onClick={() => setStep(2)}>
              Back
            </Button>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => navigate('/admin/exams')}>
                Keep as Draft
              </Button>
              <Button loading={publishMut.isPending} onClick={() => publishMut.mutate()}>
                Publish Exam
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
