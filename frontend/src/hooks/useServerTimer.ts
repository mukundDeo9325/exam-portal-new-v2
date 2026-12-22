import { useEffect, useRef, useState } from 'react';

export function useServerTimer(
  serverTimeIso: string | null,
  deadlineAtIso: string | null,
  enabled: boolean,
  onExpire: () => void
) {
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const expiredFiredRef = useRef(false);
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;

  useEffect(() => {
    if (!enabled || !serverTimeIso || !deadlineAtIso) return;
    expiredFiredRef.current = false;

    const serverMs = Date.parse(serverTimeIso);
    const deadlineMs = Date.parse(deadlineAtIso);
    if (Number.isNaN(serverMs) || Number.isNaN(deadlineMs)) return;

    // Anchor remaining time strictly to serverTime vs deadlineAt, immune to device clock skew
    const initialRemainingMs = Math.max(0, deadlineMs - serverMs);
    const anchoredAtPerf = Date.now();

    const tick = () => {
      const elapsed = Date.now() - anchoredAtPerf;
      const leftMs = Math.max(0, initialRemainingMs - elapsed);
      const leftSec = Math.ceil(leftMs / 1000);
      setRemainingSeconds(leftSec);
      if (leftMs <= 0 && !expiredFiredRef.current) {
        expiredFiredRef.current = true;
        onExpireRef.current();
      }
    };

    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [serverTimeIso, deadlineAtIso, enabled]);

  const urgency: 'normal' | 'warning' | 'danger' =
    remainingSeconds <= 60 ? 'danger' : remainingSeconds <= 300 ? 'warning' : 'normal';

  return { remainingSeconds, urgency };
}
