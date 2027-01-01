// What a phase change shows (T95, D22): a full-screen cover for the big moments, a banner for the rest.

import type { PlayerView } from '../retro/project';
import type { Phase } from '../retro/types';

export type Mask = 'context' | 'vote' | 'finish';
export type Transition = { readonly kind: 'cover'; readonly mask: Mask } | { readonly kind: 'banner'; readonly phase: Phase };

const COVERS: Readonly<Partial<Record<Phase, Mask>>> = { vote: 'vote', done: 'finish' };
type Seen = Pick<PlayerView, 'phase' | 'startedAt'>;

/** Null for the first view (`prev` null), which is where the viewer came in, and where the phase stays. */
export function transition(prev: Seen | null, next: Seen): Transition | null {
  if (prev === null || prev.phase === next.phase) return null;
  // The retro starts as the room first leaves the campfire, where every room opens.
  const starting = prev.startedAt === null && next.startedAt !== null;
  const mask = starting ? 'context' : COVERS[next.phase];
  return mask ? { kind: 'cover', mask } : { kind: 'banner', phase: next.phase };
}
