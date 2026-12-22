import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as endpoints from '../api/endpoints';
import { useExamAutosave } from '../hooks/useExamAutosave';

describe('useExamAutosave', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('debounces saves by 500ms, increments seq, queues in sessionStorage on failure, and retries', async () => {
    const saveSpy = vi
      .spyOn(endpoints.attemptsApi, 'saveAnswer')
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValueOnce({ data: { saved: true, ignored: false } });

    const { result } = renderHook(() => useExamAutosave('att-1', [], true, 500));

    act(() => {
      result.current.updateAnswer('q-1', () => ({ selected: ['A'], markedForReview: false }));
      result.current.updateAnswer('q-1', () => ({ selected: ['B'], markedForReview: true }));
    });

    expect(result.current.answers['q-1'].seq).toBe(2);
    expect(window.sessionStorage.getItem('exam-portal-unsaved:att-1')).toContain('"seq":2');

    // First attempt after 500ms fails -> offline status, queued
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(result.current.saveStatus).toBe('offline');
    expect(result.current.pendingCount).toBe(1);

    // Retry with backoff succeeds
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(saveSpy).toHaveBeenCalledTimes(2);
    expect(result.current.saveStatus).toBe('saved');
    expect(result.current.pendingCount).toBe(0);
    expect(window.sessionStorage.getItem('exam-portal-unsaved:att-1')).toBeNull();
  });
});
