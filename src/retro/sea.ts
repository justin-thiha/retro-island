// When the sea around the island opens. Before the summit the water sends a player back
// to the trail, so nobody wanders off mid-retro; from the actions phase on, the retro's
// work is at the summit and anyone may swim out to the horizon islands.

import type { Phase } from './types';

export type Sea = 'closed' | 'open';

const OPEN_FROM: ReadonlySet<Phase> = new Set(['actions', 'done']);

export function seaFor(phase: Phase): Sea {
  return OPEN_FROM.has(phase) ? 'open' : 'closed';
}
