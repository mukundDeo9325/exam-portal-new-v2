import { useCallback, useEffect, useRef, useState } from 'react';
import { attemptsApi } from '../api/endpoints';
import { AttemptAnswer } from '../types/api';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'offline';

export interface LocalAnswerState {
  selected: string[];
  markedForReview: boolean;
  seq: number;
  dirty?: boolean;
}

const STORAGE_PREFIX = 'exam-portal-unsaved:';

function readPendingFromSession(attemptId: string): Record<string, LocalAnswerState> {
  try {
    const raw = window.sessionStorage.getItem(`${STORAGE_PREFIX}${attemptId}`);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, LocalAnswerState>;
  } catch {
    return {};
  }
}

function writePendingToSession(attemptId: string, pending: Record<string, LocalAnswerState>): void {
  try {
    if (Object.keys(pending).length === 0) {
      window.sessionStorage.removeItem(`${STORAGE_PREFIX}${attemptId}`);
    } else {
      window.sessionStorage.setItem(`${STORAGE_PREFIX}${attemptId}`, JSON.stringify(pending));
    }
  } catch {
    // Ignore storage quota errors; in-memory queue remains active
  }
}

export function useExamAutosave(
  attemptId: string | undefined,
  initialAnswers: AttemptAnswer[] | undefined,
  active: boolean,
  debounceMs = 500
) {
  const [answers, setAnswers] = useState<Record<string, LocalAnswerState>>({});
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [pendingCount, setPendingCount] = useState(0);

  const pendingRef = useRef<Record<string, LocalAnswerState>>({});
  const timersRef = useRef<Record<string, number>>({});
  const retryTimerRef = useRef<number | null>(null);
  const retryAttemptRef = useRef(0);

  const syncPendingState = useCallback(() => {
    if (!attemptId) return;
    writePendingToSession(attemptId, pendingRef.current);
    setPendingCount(Object.keys(pendingRef.current).length);
  }, [attemptId]);

  const sendQuestionSave = useCallback(
    async (questionId: string, item: LocalAnswerState): Promise<boolean> => {
      if (!attemptId) return true;
      try {
        await attemptsApi.saveAnswer(attemptId, questionId, {
          selected: item.selected,
          markedForReview: item.markedForReview,
          seq: item.seq
        });
        const currentPending = pendingRef.current[questionId];
        if (currentPending && currentPending.seq <= item.seq) {
          delete pendingRef.current[questionId];
          syncPendingState();
        }
        return true;
      } catch {
        return false;
      }
    },
    [attemptId, syncPendingState]
  );

  const flushPending = useCallback(async (): Promise<boolean> => {
    if (!attemptId) return true;
    const entries = Object.entries(pendingRef.current);
    if (entries.length === 0) {
      setSaveStatus('saved');
      retryAttemptRef.current = 0;
      return true;
    }

    setSaveStatus('saving');
    let allOk = true;
    for (const [qId, item] of entries) {
      const ok = await sendQuestionSave(qId, item);
      if (!ok) allOk = false;
    }

    if (allOk && Object.keys(pendingRef.current).length === 0) {
      setSaveStatus('saved');
      retryAttemptRef.current = 0;
      return true;
    }

    setSaveStatus('offline');
    if (retryTimerRef.current === null && active) {
      retryAttemptRef.current = Math.min(retryAttemptRef.current + 1, 6);
      const baseDelay = Math.min(15_000, 1000 * 2 ** (retryAttemptRef.current - 1));
      const jitter = Math.floor(Math.random() * 500);
      retryTimerRef.current = window.setTimeout(() => {
        retryTimerRef.current = null;
        void flushPending();
      }, baseDelay + jitter);
    }
    return false;
  }, [active, attemptId, sendQuestionSave]);

  // Hydrate from server + merge any newer unsaved sessionStorage entries
  useEffect(() => {
    if (!attemptId || !initialAnswers) return;
    const merged: Record<string, LocalAnswerState> = {};
    for (const a of initialAnswers) {
      merged[a.questionId] = {
        selected: a.selected,
        markedForReview: a.markedForReview,
        seq: a.seq
      };
    }

    const storedPending = readPendingFromSession(attemptId);
    const restoredPending: Record<string, LocalAnswerState> = {};
    for (const [qId, local] of Object.entries(storedPending)) {
      const serverSeq = merged[qId]?.seq || 0;
      if (local.seq > serverSeq) {
        merged[qId] = { ...local, dirty: true };
        restoredPending[qId] = local;
      }
    }

    setAnswers(merged);
    pendingRef.current = restoredPending;
    syncPendingState();

    if (Object.keys(restoredPending).length > 0 && active) {
      void flushPending();
    }
  }, [attemptId, initialAnswers, active, flushPending, syncPendingState]);

  useEffect(() => {
    if (!active) return;
    const onOnline = () => {
      void flushPending();
    };
    const onOffline = () => {
      setSaveStatus('offline');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      for (const t of Object.values(timersRef.current)) {
        window.clearTimeout(t);
      }
      timersRef.current = {};
    };
  }, [active, flushPending]);

  const updateAnswer = useCallback(
    (questionId: string, updater: (prev: LocalAnswerState) => { selected: string[]; markedForReview: boolean }) => {
      if (!attemptId || !active) return;

      setAnswers((prevMap) => {
        const current = prevMap[questionId] || { selected: [], markedForReview: false, seq: 0 };
        const nextValues = updater(current);
        const nextState: LocalAnswerState = {
          selected: nextValues.selected,
          markedForReview: nextValues.markedForReview,
          seq: current.seq + 1,
          dirty: true
        };

        pendingRef.current[questionId] = nextState;
        syncPendingState();
        setSaveStatus('saving');

        if (timersRef.current[questionId]) {
          window.clearTimeout(timersRef.current[questionId]);
        }
        timersRef.current[questionId] = window.setTimeout(() => {
          delete timersRef.current[questionId];
          void flushPending();
        }, debounceMs);

        return { ...prevMap, [questionId]: nextState };
      });
    },
    [active, attemptId, debounceMs, flushPending, syncPendingState]
  );

  return {
    answers,
    saveStatus,
    pendingCount,
    updateAnswer,
    flushPending
  };
}
