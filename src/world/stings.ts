// Which sounds a change of view makes (T96). They come only from beats the whole room sees at once: never
// from the viewer's own cards, mood or votes, nor from a count that moves when one player acts (D5).

import motion from '../../art/motion/motion.json';
import { STING_S, type play as playSting, type Sting } from '../app/sound';
import type { RoomClient } from '../net/room';
import type { PlayerView } from '../retro/project';
import { beats } from './celebrations';
import { followViews } from './followViews';
import { transition } from './transitions';

/** `step` is a flip's place in its batch. */
interface Cue {
  readonly sting: Sting;
  readonly step?: number;
}

/** The stings between two views, in the order they play. The first view (`prev` null) is where the viewer came in, so it is silent. */
export function stings(prev: PlayerView | null, next: PlayerView): readonly Cue[] {
  if (prev === null) return [];
  const out: Cue[] = [];
  const shared = beats(prev, next);
  const change = transition(prev, next);
  if (change) out.push({ sting: change.kind });
  if (shared.some((beat) => beat !== 'reveal')) out.push({ sting: 'celebrate' });
  if (shared.includes('reveal')) {
    const shown = new Set(prev.cards.map((c) => c.id));
    next.cards.filter((c) => !shown.has(c.id)).forEach((_, step) => out.push({ sting: 'flip', step }));
  }
  return out;
}

const { gapMs, maxTotalMs, flipMs } = motion.reveal;

/** Lays one view's stings end to end. Flips keep the reveal's own rhythm, so they overlap. */
export function cues(list: readonly Cue[]): readonly (Cue & { readonly delayS: number })[] {
  const flips = list.filter((b) => b.sting === 'flip').length;
  const gapS = Math.min(gapMs, (maxTotalMs - flipMs) / Math.max(1, flips - 1)) / 1000;
  let start = 0;
  let end = 0;
  return list.map((beat) => {
    if (!beat.step) start = end;
    const delayS = start + (beat.step ?? 0) * gapS;
    end = delayS + STING_S[beat.sting];
    return { ...beat, delayS };
  });
}

/** Plays each view's stings as it arrives. */
export const followStings = (room: Pick<RoomClient, 'getView' | 'subscribe'>, play: typeof playSting): (() => void) =>
  followViews(room, (prev, next) => {
    for (const { sting, ...opts } of cues(stings(prev, next))) play(sting, opts);
  });
