// The console's feed (spec layouts.console.feed): room totals, joins and leaves only (D5).
// Read off two successive facilitator views, so it can show nothing the view does not hold.

import type { PlayerView } from '../retro/project';
import { runSheet } from '../retro/runsheet';

export type FeedEvent =
  | { readonly kind: 'joined' | 'left'; readonly name: string }
  | { readonly kind: 'moods'; readonly logged: number; readonly everyone: number }
  /** The run sheet's own count, so the feed and the check agree. */
  | { readonly kind: 'cards'; readonly written: number };

const othersPending = (v: PlayerView) => v.pending.well + v.pending.improve + v.pending.ask;
const present = (v: PlayerView) => v.players.filter((p) => p.present);

/**
 * What changed between two views, oldest first. The cards line follows only the pending counts
 * the room steps for every client (each reveal, then every 30 seconds), never a live count, and
 * not at a reveal, where the face-down count drops because the cards turned over.
 */
export function feedEvents(prev: PlayerView, next: PlayerView): FeedEvent[] {
  const out: FeedEvent[] = [];
  const was = new Set(present(prev).map((p) => p.id));
  const now = new Set(present(next).map((p) => p.id));
  for (const p of present(next)) if (!was.has(p.id)) out.push({ kind: 'joined', name: p.name });
  for (const p of present(prev)) if (!now.has(p.id)) out.push({ kind: 'left', name: next.players.find((q) => q.id === p.id)?.name ?? p.name });
  if (prev.mood.kind === 'open' && next.mood.kind === 'open' && prev.mood.logged !== next.mood.logged) {
    out.push({ kind: 'moods', logged: next.mood.logged, everyone: next.players.length });
  }
  if (othersPending(prev) !== othersPending(next) && prev.batches === next.batches) {
    out.push({ kind: 'cards', written: runSheet(next, 0).waiting });
  }
  return out;
}
