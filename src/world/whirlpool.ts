// The whirlpool in the sea beside the summit: a way out of the retro once the sea opens.
// Pure and three-free: the controller reads it for the pull and the dive, the world
// draws it, and the sea mesh leaves a hole where it turns.

import look from '../../art/island/look.json';
import { heightAt, SWIM_FLOOR } from './ground/height';
import { STOPS } from './ground/stops';

export interface Whirlpool {
  readonly x: number;
  readonly z: number;
  /** The swirl's rim: inside it the water pulls a swimmer in or pushes them out. */
  readonly radius: number;
  /** Reaching this close to the centre under your own stroke is the dive. */
  readonly core: number;
}

const SEARCH_STEP = 0.5;
const SEARCH_ANGLES = 180;

/** Every sample across the swirl is deep enough to swim in, so the vortex never cuts into a beach. */
function deepAcross(x: number, z: number, radius: number): boolean {
  if (heightAt(x, z) >= SWIM_FLOOR) return false;
  for (const r of [radius * 0.5, radius]) {
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      if (heightAt(x + Math.cos(a) * r, z + Math.sin(a) * r) >= SWIM_FLOOR) return false;
    }
  }
  return true;
}

/** The deep-water spot nearest the summit stop, found by widening rings around it. */
export function nearestDeepWater(from: { x: number; z: number }, radius: number): { x: number; z: number } {
  for (let d = 0; d < 400; d += SEARCH_STEP) {
    for (let k = 0; k < SEARCH_ANGLES; k++) {
      const a = (k / SEARCH_ANGLES) * Math.PI * 2;
      const x = from.x + Math.cos(a) * d;
      const z = from.z + Math.sin(a) * d;
      if (deepAcross(x, z, radius)) return { x, z };
    }
  }
  throw new Error('no deep water near the summit');
}

export const WHIRLPOOL: Whirlpool = {
  ...nearestDeepWater(STOPS.summit, look.whirlpool.radius),
  radius: look.whirlpool.radius,
  core: look.whirlpool.core,
};

/** Within this many metres of the centre the prompt beside the whirlpool shows; it reaches the nearest shore. */
export const PROMPT_REACH = 28;

export function nearWhirlpool(w: Whirlpool, p: { x: number; z: number }): boolean {
  return Math.hypot(p.x - w.x, p.z - w.z) < PROMPT_REACH;
}
