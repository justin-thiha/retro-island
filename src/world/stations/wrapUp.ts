// Where the wrap-up reads (T84) stand at the summit and when standing somewhere counts as an
// answer. Pure, so the drawing, the tracker and the tests share one placement.

import look from '../../../art/island/look.json';
import { SCORES, type ActionId } from '../../retro/types';
import { STOPS } from '../ground/stops';
import type { PlayerMode } from '../player/controller';
import type { Flag } from './layout';

const S = look.stations.summit.stones;

export interface Stone {
  readonly x: number;
  readonly z: number;
  /** Turns a number lying on it to read from the summit's centre. */
  readonly yaw: number;
}

export const STONES: readonly Stone[] = SCORES.map((_, i) => {
  const a = ((S.start + i * S.step) * Math.PI) / 180;
  return { x: STOPS.summit.x + Math.cos(a) * S.r, z: STOPS.summit.z + Math.sin(a) * S.r, yaw: Math.atan2(-Math.cos(a), -Math.sin(a)) };
});

/** A stone's top: just proud of the higher of its middle and its inner edge, since the ground falls away outwards. */
export function stoneTop({ x, z }: Stone, heightAt: (x: number, z: number) => number): number {
  const { x: cx, z: cz } = STOPS.summit;
  const inner = 1 - S.radius / S.r;
  return Math.max(heightAt(x, z), heightAt(cx + (x - cx) * inner, cz + (z - cz) * inner)) + S.lip;
}

type At = { readonly x: number; readonly z: number };

/** The index of the stone underfoot. */
export function stoneAt(p: At): number | null {
  const i = STONES.findIndex((s) => Math.hypot(p.x - s.x, p.z - s.z) <= S.radius);
  return i === -1 ? null : i;
}

/** How close to a planted flag a player holds up their own. */
export const FLAG_REACH = 1.6;

/** The action whose flag a player stands at: the nearest planted one in reach. A furled one is a draft, which takes no vote. */
export function flagAt(p: At, flags: readonly Flag[]): ActionId | null {
  let best: ActionId | null = null;
  let reach = FLAG_REACH;
  for (const f of flags) {
    const d = Math.hypot(p.x - f.x, p.z - f.z);
    if (!f.furled && d <= reach) [best, reach] = [f.action, d];
  }
  return best;
}

/** The read a player stands at: a stone while the rating is open, else the nearest flag. `flags` is empty once the votes close. */
export function spotAt(p: At, flags: readonly Flag[], rating: boolean): { readonly at: 'stone'; readonly index: number } | { readonly at: 'flag'; readonly action: ActionId } | null {
  const index = rating ? stoneAt(p) : null;
  if (index !== null) return { at: 'stone', index };
  const action = flagAt(p, flags);
  return action === null ? null : { at: 'flag', action };
}

/** How far, as a cosine, a cloth may lean in over the holder's head before it changes sides. */
const LEAN_IN = 0.15;

/**
 * The turn about its pole that shows a held flag's face to a camera at x, z in the pole's frame, where +x is over the
 * holder's head and the cloth hangs along +x at a turn of 0. Both faces carry the number, so the cloth always hangs
 * out from the head. `was` is the turn before: a camera in line with the head would otherwise flip it every frame.
 */
export function clothTurn(x: number, z: number, was: number | null): number {
  const face = Math.atan2(x, z);
  const [out, over] = Math.cos(face) <= 0 ? [face, face + Math.PI] : [face + Math.PI, face];
  return was !== null && Math.cos(over) < LEAN_IN && Math.cos(over - was) > 0 ? over : out;
}

/** How long a player stands on a stone before it counts, so walking across one does not. */
export const DWELL_S = 0.6;

export interface Standing {
  readonly stone: number | null;
  readonly seconds: number;
  /** It has counted already, or never will: they did not step onto it. */
  readonly spent: boolean;
}

/**
 * Follows the stone underfoot; `counts` on the one tick that it becomes the answer. Only a player's own steps do:
 * being carried, thrown, swept or set down on a stone starts again from null, and so does standing there when the
 * rating opens.
 */
export function stand(was: Standing | null, mode: PlayerMode['kind'], stone: number | null, dt: number): { readonly now: Standing | null; readonly counts: boolean } {
  const jumping = mode === 'airborne' && was !== null;
  if (mode !== 'grounded' && !jumping) return { now: null, counts: false };
  const under = jumping ? null : stone;
  if (was === null || was.stone !== under) return { now: { stone: under, seconds: 0, spent: was === null }, counts: false };
  const seconds = was.seconds + dt;
  const counts = under !== null && !was.spent && seconds >= DWELL_S;
  return { now: { stone: under, seconds, spent: was.spent || counts }, counts };
}
