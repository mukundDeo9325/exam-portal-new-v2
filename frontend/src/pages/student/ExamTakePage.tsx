import { useMutation, useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  Clock,
  CloudOff,
  Grid,
  Loader2,
  X
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { attemptsApi } from '../../api/endpoints';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Skeleton } from '../../components/ui/Skeleton';
import { useToast } from '../../components/ui/Toast';
import { useExamAutosave } from '../../hooks/useExamAutosave';
import { useServerTimer } from '../../hooks/useServerTimer';
import { PracticalQuestion } from '../../practical/PracticalQuestion';
import { usePracticalUpload } from '../../practical/usePracticalUpload';
import { formatDurationSeconds } from '../../utils/time';

export function ExamTakePage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const navigate = useNavigate();
  const { pushToast } = useToast();

  const [currentIndex, setCurrentIndex] = useState(0);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [tabSwitches, setTabSwitches] = useState(0);

  const attemptQuery = useQuery({
    queryKey: ['attempt-detail', attemptId],
    queryFn: () => attemptsApi.get(attemptId!),
    enabled: Boolean(attemptId),
    refetchOnWindowFocus: false
  });

  const attempt = attemptQuery.data?.data;
  const isInProgress = attempt?.status === 'IN_PROGRESS';

  const { answers, saveStatus, pendingCount, updateAnswer, flushPending } = useExamAutosave(
    attempt?.id,
    attempt?.answers,
    Boolean(isInProgress)
  );

  const practicalState = usePracticalUpload(attempt?.id, Boolean(isInProgress));

  const submitMutation = useMutation({
    mutationFn: async () => {
      await flushPending();
      return attemptsApi.submit(attemptId!);
    },
    onSuccess: () => {
      pushToast('success', 'Exam submitted successfully');
      navigate('/student', { replace: true });
    },
    onError: (err) => {
      pushToast('error', err instanceof ApiError ? err.message : 'Submit failed. Please retry.');
    }
  });

  const handleTimerExpire = useCallback(() => {
    if (!submitMutation.isPending && isInProgress) {
      pushToast('info', 'Time is up. Submitting your answers...');
      submitMutation.mutate();
    }
  }, [isInProgress, pushToast, submitMutation]);

  const { remainingSeconds, urgency } = useServerTimer(
    attempt?.serverTime || null,
    attempt?.deadlineAt || null,
    Boolean(isInProgress),
    handleTimerExpire
  );

  // Warn before leaving page
  useEffect(() => {
    if (!isInProgress) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isInProgress]);

  // Count tab switches for on-screen warning only
  useEffect(() => {
    if (!isInProgress) return;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        setTabSwitches((c) => c + 1);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [isInProgress]);

  if (attemptQuery.isLoading) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 p-6">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  if (attemptQuery.isError || !attempt) {
    return (
      <div className="mx-auto max-w-xl p-6">
        <Card className="space-y-3">
          <p className="text-sm text-danger-600">Unable to load this exam attempt.</p>
          <Button variant="secondary" onClick={() => navigate('/student')}>
            Back to Dashboard
          </Button>
        </Card>
      </div>
    );
  }

  if (!isInProgress) {
    return (
      <div className="mx-auto max-w-xl p-6">
        <Card className="space-y-4 text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-success-600" />
          <h1 className="text-xl font-bold">{attempt.title}</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            This attempt has already been submitted ({attempt.status}).
          </p>
          <div className="flex justify-center gap-2">
            <Button onClick={() => navigate('/student')}>Back to Dashboard</Button>
            <Button variant="secondary" onClick={() => navigate('/student/results')}>
              View Results
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const questions = attempt.questions;
  // The practical question is number 30 (or last, if the exam has fewer than 29 other questions).
  const { practical } = practicalState;
  const practicalIndex = practical ? Math.min(29, questions.length) : -1;
  // null marks the practical question's place in the list.
  const items: ((typeof questions)[number] | null)[] = [...questions];
  if (practical) items.splice(practicalIndex, 0, null);
  const isPractical = currentIndex === practicalIndex;
  const currentQuestion = items[currentIndex];
  const currentAnswer = currentQuestion
    ? answers[currentQuestion.id] || { selected: [], markedForReview: false, seq: 0 }
    : { selected: [], markedForReview: false, seq: 0 };

  const answeredCount =
    questions.filter((q) => (answers[q.id]?.selected.length || 0) > 0).length + (practical?.upload ? 1 : 0);
  const markedCount = questions.filter((q) => answers[q.id]?.markedForReview).length;
  const unansweredCount = items.length - answeredCount;

  const toggleOption = (key: string) => {
    if (!currentQuestion) return;
    updateAnswer(currentQuestion.id, (prev) => {
      if (currentQuestion.type === 'SINGLE') {
        return { selected: [key], markedForReview: prev.markedForReview };
      }
      const set = new Set(prev.selected);
      if (set.has(key)) set.delete(key);
      else set.add(key);
      return { selected: Array.from(set).sort(), markedForReview: prev.markedForReview };
    });
  };

  const clearResponse = () => {
    if (!currentQuestion) return;
    updateAnswer(currentQuestion.id, (prev) => ({
      selected: [],
      markedForReview: prev.markedForReview
    }));
  };

  const toggleMarkForReview = () => {
    if (!currentQuestion) return;
    updateAnswer(currentQuestion.id, (prev) => ({
      selected: prev.selected,
      markedForReview: !prev.markedForReview
    }));
  };

  const renderPalette = () => (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Question Palette</h2>
        <span className="text-xs text-slate-500">
          {answeredCount}/{items.length} answered
        </span>
      </div>
      <div className="grid grid-cols-5 gap-2">
        {items.map((q, idx) => {
          const ans = q ? answers[q.id] : undefined;
          const isAnswered = q ? (ans?.selected.length || 0) > 0 : Boolean(practical?.upload);
          const isMarked = Boolean(ans?.markedForReview);
          const isCurrent = idx === currentIndex;

          let style =
            'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200';
          if (isMarked) {
            style = 'border-warning-600 bg-warning-50 text-warning-700 dark:bg-warning-600/20 dark:text-amber-200';
          } else if (isAnswered) {
            style = 'border-success-600 bg-success-50 text-success-700 dark:bg-success-600/20 dark:text-green-200';
          }
          if (isCurrent) {
            style += ' ring-2 ring-primary-600 font-bold';
          }

          return (
            <button
              key={q?.id ?? 'practical'}
              type="button"
              onClick={() => {
                setCurrentIndex(idx);
                setPaletteOpen(false);
              }}
              aria-label={`Question ${idx + 1}${isAnswered ? ', answered' : ', unanswered'}${
                isMarked ? ', marked for review' : ''
              }`}
              className={`relative flex h-10 items-center justify-center rounded-lg border text-sm transition-colors ${style}`}
            >
              {idx + 1}
              {isMarked && (
                <span aria-hidden="true" className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-warning-600" />
              )}
            </button>
          );
        })}
      </div>
      <div className="space-y-1.5 border-t border-slate-200 pt-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
        <p>● Answered: {answeredCount}</p>
        <p>○ Unanswered: {unansweredCount}</p>
        <p>⚑ Marked for review: {markedCount}</p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white px-4 py-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-base font-bold text-slate-900 dark:text-slate-100">{attempt.title}</h1>
            <p className="text-xs text-slate-500">
              Question {currentIndex + 1} of {items.length}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Badge
              tone={
                saveStatus === 'offline'
                  ? 'danger'
                  : saveStatus === 'saving'
                  ? 'warning'
                  : 'success'
              }
            >
              {saveStatus === 'saving' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {saveStatus === 'saved' && <CheckCircle2 className="h-3.5 w-3.5" />}
              {saveStatus === 'offline' && <CloudOff className="h-3.5 w-3.5" />}
              <span>
                {saveStatus === 'saving'
                  ? 'Saving...'
                  : saveStatus === 'offline'
                  ? `Offline (${pendingCount} queued)`
                  : 'Saved'}
              </span>
            </Badge>

            <div
              role="timer"
              aria-live="off"
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-mono text-sm font-bold ${
                urgency === 'danger'
                  ? 'bg-danger-600 text-white'
                  : urgency === 'warning'
                  ? 'bg-warning-50 text-warning-700 border border-warning-600/40 dark:bg-warning-600/20 dark:text-amber-200'
                  : 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
              }`}
            >
              <Clock className="h-4 w-4" />
              <span>{formatDurationSeconds(remainingSeconds)}</span>
            </div>

            <Button
              variant="secondary"
              size="sm"
              className="lg:hidden"
              onClick={() => setPaletteOpen(true)}
            >
              <Grid className="h-4 w-4" />
              Palette
            </Button>

            <Button
              size="sm"
              onClick={() => {
                if (practicalState.uploading) {
                  pushToast('info', 'Your video is still uploading. Submit after it finishes.');
                  return;
                }
                setConfirmSubmitOpen(true);
              }}
            >
              Submit Exam
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
        {saveStatus === 'offline' && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-danger-600/30 bg-danger-50 p-3 text-sm text-danger-700 dark:bg-danger-600/10 dark:text-red-200"
          >
            <CloudOff className="h-4 w-4 shrink-0" />
            <span>
              Connection interrupted. {pendingCount} unsaved answer(s) are safely stored locally and retrying automatically.
            </span>
          </div>
        )}

        {practicalState.loadFailed && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-2 rounded-lg border border-danger-600/30 bg-danger-50 p-3 text-sm text-danger-700 dark:bg-danger-600/10 dark:text-red-200"
          >
            <span>The practical question could not be loaded.</span>
            <Button variant="secondary" size="sm" onClick={practicalState.retry}>
              Retry
            </Button>
          </div>
        )}

        {tabSwitches > 0 && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-lg border border-warning-600/30 bg-warning-50 p-3 text-xs text-warning-700 dark:bg-warning-600/10 dark:text-amber-200"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              Notice: You switched away from this tab {tabSwitches} time(s). Please stay focused on your exam (informational reminder only).
            </span>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
          {(currentQuestion || isPractical) && (
            <Card className="space-y-6">
              {currentQuestion ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone="primary">
                      {currentQuestion.type === 'SINGLE' ? 'Single Choice' : 'Multiple Choice (exact match)'}
                    </Badge>
                    {currentAnswer.markedForReview && <Badge tone="warning">Marked for Review</Badge>}
                  </div>

                  <p className="text-base font-medium leading-relaxed text-slate-900 dark:text-slate-100">
                    {currentIndex + 1}. {currentQuestion.text}
                  </p>

                  <div
                    role={currentQuestion.type === 'SINGLE' ? 'radiogroup' : 'group'}
                    aria-label="Answer options"
                    className="space-y-3"
                  >
                    {currentQuestion.options.map((opt) => {
                      const checked = currentAnswer.selected.includes(opt.key);
                      return (
                        <label
                          key={opt.key}
                          className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${
                            checked
                              ? 'border-primary-600 bg-primary-50/70 dark:bg-primary-600/20'
                              : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <input
                            type={currentQuestion.type === 'SINGLE' ? 'radio' : 'checkbox'}
                            name={`q-${currentQuestion.id}`}
                            checked={checked}
                            onChange={() => toggleOption(opt.key)}
                            className="mt-1 h-4 w-4 text-primary-600"
                          />
                          <span className="text-sm text-slate-800 dark:text-slate-100">
                            <strong className="mr-2">{opt.key}.</strong>
                            {opt.text}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </>
              ) : (
                <PracticalQuestion number={currentIndex + 1} state={practicalState} />
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
                <div className={`flex flex-wrap gap-2 ${isPractical ? 'invisible' : ''}`}>
                  <Button variant="secondary" size="sm" onClick={clearResponse}>
                    Clear Response
                  </Button>
                  <Button variant="secondary" size="sm" onClick={toggleMarkForReview}>
                    <Bookmark className="h-4 w-4" />
                    {currentAnswer.markedForReview ? 'Unmark Review' : 'Mark for Review'}
                  </Button>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    disabled={currentIndex === 0}
                    onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    disabled={currentIndex === items.length - 1}
                    onClick={() => setCurrentIndex((i) => Math.min(items.length - 1, i + 1))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </Card>
          )}

          <Card className="hidden h-fit lg:block">{renderPalette()}</Card>
        </div>
      </div>

      {paletteOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 lg:hidden">
          <div className="w-80 bg-white p-5 shadow-xl dark:bg-slate-900">
            <div className="mb-4 flex justify-end">
              <button type="button" onClick={() => setPaletteOpen(false)} aria-label="Close palette">
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderPalette()}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmSubmitOpen}
        title="Submit exam?"
        description={
          <div className="space-y-2">
            <p>Once submitted, you cannot change your answers.</p>
            <ul className="rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800">
              <li>Answered: <strong>{answeredCount}</strong></li>
              <li>Unanswered: <strong>{unansweredCount}</strong></li>
              <li>Marked for review: <strong>{markedCount}</strong></li>
              {practical && (
                <li>Practical video: <strong>{practical.upload ? 'Uploaded' : 'Not uploaded'}</strong></li>
              )}
            </ul>
          </div>
        }
        confirmLabel="Submit Final Answers"
        loading={submitMutation.isPending}
        onConfirm={() => submitMutation.mutate()}
        onCancel={() => setConfirmSubmitOpen(false)}
      />
    </div>
  );
}
