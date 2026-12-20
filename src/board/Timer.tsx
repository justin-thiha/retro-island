import { useEffect, useState } from 'react';
import { useRetro } from '../app/store';
import { formatClock, remainingMs } from './clock';

/** Re-renders the caller every `everyMs` (250 by default) while active, reading the clock at render time. */
export function useNow(active: boolean, everyMs = 250): number {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setTick((t) => t + 1), everyMs);
    return () => window.clearInterval(id);
  }, [active, everyMs]);
  return Date.now();
}

/** The HUD clock for players. The facilitator's one timer is the command bar's (spec rules.oneTimer). */
export function Timer() {
  const timer = useRetro((s) => s.view.timer);
  const finished = useRetro((s) => s.view.phase === 'done');
  const facilitating = useRetro((s) => s.view.you.isFacilitator);
  const now = useNow(timer.kind === 'running');
  // A finished retro takes no timer events, so a 0:00 clock would only mislead.
  if (finished || facilitating) return null;
  return (
    <div className="chip timer" data-timer-kind={timer.kind}>
      <span className="sr-only">Time left</span>
      <span data-timer role="timer">
        {formatClock(remainingMs(timer, now))}
      </span>
    </div>
  );
}
