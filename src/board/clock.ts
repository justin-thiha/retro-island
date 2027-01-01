import type { Timer } from '../retro/types';

/** Negative once the time is up. */
export function remainingMs(timer: Timer, now: number): number {
  switch (timer.kind) {
    case 'idle':
      return timer.durationMs;
    case 'paused':
      return timer.remainingMs;
    case 'running':
      return timer.endsAt - now;
  }
}

/** What a clock shows: m:ss left, rounded up so 0:00 means time is up, then m:ss over, counting up. */
export function readClock(leftMs: number): { readonly time: string; readonly over: boolean } {
  const over = leftMs <= 0;
  const total = over ? Math.floor(-leftMs / 1000) : Math.ceil(leftMs / 1000);
  return { time: `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`, over };
}
