import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useServerTimer } from '../hooks/useServerTimer';

describe('useServerTimer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('computes countdown from serverTime and deadlineAt regardless of skewed device clock and fires onExpire at 0', () => {
    // Device clock is set 2 hours in the future, but server says 3 seconds remain
    vi.setSystemTime(new Date('2026-01-01T12:00:00.000Z'));
    const onExpire = vi.fn();

    const { result } = renderHook(() =>
      useServerTimer('2026-01-01T10:00:00.000Z', '2026-01-01T10:00:03.000Z', true, onExpire)
    );

    expect(result.current.remainingSeconds).toBe(3);
    expect(result.current.urgency).toBe('danger');

    act(() => {
      vi.advanceTimersByTime(3000);
    });

    expect(result.current.remainingSeconds).toBe(0);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });
});
