// The beats the whole room sees at once (T71), as changes between two views: never the viewer's own cards,
// mood or votes, nor a count that moves when one player acts (D5). The stings and the effects share them.

import type { RoomClient } from '../net/room';
import type { PlayerView } from '../retro/project';
import { followViews } from './followViews';

export type Beat = 'reveal' | 'moods' | 'votes' | 'finish';

const justClosed = (was: { readonly kind: string }, now: { readonly kind: string }): boolean => was.kind !== 'closed' && now.kind === 'closed';

/**
 * The beats between two views. The first view (`prev` null) is where the viewer came in, so it has none. A
 * check that a phase change closes on its way has none either: the room is already leaving for the next stop.
 */
export function beats(prev: PlayerView | null, next: PlayerView): readonly Beat[] {
  if (prev === null) return [];
  const out: Beat[] = [];
  if (next.phase !== prev.phase) {
    if (next.phase === 'done') out.push('finish');
  } else {
    if (justClosed(prev.mood, next.mood)) out.push('moods');
    if (justClosed(prev.votes, next.votes)) out.push('votes');
  }
  if (next.batches > prev.batches) out.push('reveal');
  return out;
}

export const followBeats = (room: Pick<RoomClient, 'getView' | 'subscribe'>, onBeat: (beat: Beat, view: PlayerView) => void): (() => void) =>
  followViews(room, (prev, next) => {
    for (const beat of beats(prev, next)) onBeat(beat, next);
  });

/** The room's `celebrations` extra. A room server without extras counts as on. */
export const celebrationsOn = (room: Pick<RoomClient, 'getView'>): boolean => room.getView().retro?.toys.get().extras?.celebrations ?? true;
