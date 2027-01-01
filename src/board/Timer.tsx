import { useEffect, useState } from 'react';
import { useRetro } from '../app/store';
import { useRunsRoom } from '../app/useRunsRoom';
import { readClock, remainingMs } from './clock';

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
  const runsRoom = useRunsRoom();
  const now = useNow(timer.kind === 'running');
  // A finished retro takes no timer events, so a clock would only mislead.
  if (finished || runsRoom) return null;
  const { time, over } = readClock(remainingMs(timer, now));
  return (
    <div className="chip timer" data-timer-kind={timer.kind} data-timer-over={over}>
      {!over && <span className="sr-only">Time left</span>}
      <span data-timer role="timer">
        {time}
      </span>
      {over && <span className="timer-note"> over time</span>}
      {timer.kind === 'paused' && <span className="timer-note"> Paused</span>}
    </div>
  );
}
