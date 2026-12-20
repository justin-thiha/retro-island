// The console's agenda (T78, D16): each phase's planned start from the time plan (T63)
// and whether the retro runs over or under it. Pure, so the console and the facilitator
// guide (T75) read the same numbers.

import type { PlayerView } from './project';
import { OPEN_PHASES, type OpenPhase } from './types';

const MINUTE = 60_000;

export interface ConsoleAgendaRow {
  readonly phase: OpenPhase;
  /** Epoch ms, on the clock the view's timers use. */
  readonly plannedStart: number;
  readonly minutes: number;
  readonly state: 'past' | 'now' | 'next';
}

export interface ConsoleAgenda {
  readonly rows: readonly ConsoleAgendaRow[];
  /** Positive past the current phase's planned end, negative before its planned start, 0 inside its slot. */
  readonly overByMs: number;
  /** When the trail started (the room stamps it as the retro leaves context); null while still in context. */
  readonly startedAt: number | null;
}

/** What is left on the context timer, the only clock there is before startedAt. */
function contextLeft(view: PlayerView, now: number): number {
  if (view.phase !== 'context') return 0;
  const t = view.timer;
  return t.kind === 'running' ? Math.max(0, t.endsAt - now) : t.kind === 'paused' ? t.remainingMs : t.durationMs;
}

/**
 * The plan is anchored where the room anchors it: startedAt is review's actual start, so it is
 * review's planned start too, and context's planned slot ends there. Before that, review is
 * planned for when the context timer runs out, so context always reads on time.
 */
export function consoleAgenda(view: PlayerView, now: number): ConsoleAgenda {
  const minutes = view.plan.minutes;
  const reviewAt = view.startedAt ?? now + contextLeft(view, now);
  const current = view.phase === 'done' ? OPEN_PHASES.length : OPEN_PHASES.indexOf(view.phase);
  let at = reviewAt - minutes.context * MINUTE;
  const rows = OPEN_PHASES.map((phase, i): ConsoleAgendaRow => {
    const row = { phase, plannedStart: at, minutes: minutes[phase], state: i < current ? 'past' : i === current ? 'now' : 'next' } as const;
    at += minutes[phase] * MINUTE;
    return row;
  });
  return { rows, overByMs: view.startedAt === null ? 0 : overBy(rows, view, now), startedAt: view.startedAt };
}

function overBy(rows: readonly ConsoleAgendaRow[], view: PlayerView, now: number): number {
  const last = rows[rows.length - 1];
  if (view.phase === 'done' || last === undefined) {
    // Finished: how the finish landed against the end of the plan.
    const end = last === undefined ? now : last.plannedStart + last.minutes * MINUTE;
    return (view.finish?.at ?? now) - end;
  }
  const row = rows.find((r) => r.state === 'now');
  if (row === undefined) return 0;
  const end = row.plannedStart + row.minutes * MINUTE;
  if (now > end) return now - end;
  if (now < row.plannedStart) return now - row.plannedStart;
  return 0;
}
