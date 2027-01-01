// Where the throwables (T70) rest when nothing carries them. No React or three.js: Throwables
// draws from these, and home.test.ts checks the ball's spots against the stations.

import look from '../../../art/island/look.json';
import type { Phase } from '../../retro/types';
import { PLANE_IDS, type PlaneId } from '../../toys/model';
import { PHASE_STOP, STOPS, type StopId } from '../ground/stops';
import type { HeightAt } from '../stations/layout';
import type { Vec3 } from '../vec3';

const { ball, plane, pile } = look.throwables;

export const BALL_RADIUS = ball.diameter / 2;

/** The ball's place beside each stop, in metres from its centre, off the trail and clear of everything the stop holds. */
export const BALL_SPOT: Readonly<Record<StopId, { readonly x: number; readonly z: number }>> = {
  fire: { x: 3.2, z: 4.6 },
  signs: { x: 5.6, z: 7.4 },
  meadow: { x: -1.4, z: 6.02 },
  stack: { x: 4.8, z: 5.4 },
  ridge: { x: 5.2, z: 5.4 },
  summit: { x: 3.64, z: 3.64 },
};

/** The ball's centre at the current phase's stop. */
export function ballHome(phase: Phase, heightAt: HeightAt): Vec3 {
  const stop = PHASE_STOP[phase];
  const x = STOPS[stop].x + BALL_SPOT[stop].x;
  const z = STOPS[stop].z + BALL_SPOT[stop].z;
  return { x, y: heightAt(x, z) + BALL_RADIUS, z };
}

/** The middle of the crate's floor, by the campfire. */
export function crateHome(heightAt: HeightAt): Vec3 {
  const x = STOPS.fire.x + Math.cos(pile.angle) * pile.r;
  const z = STOPS.fire.z + Math.sin(pile.angle) * pile.r;
  return { x, y: heightAt(x, z), z };
}

const ROWS = pile.planes / 2;

/** A plane's slot in the crate, where it stands nose up. */
export function planeHome(id: PlaneId, heightAt: HeightAt): Vec3 {
  const i = PLANE_IDS.indexOf(id);
  const crate = crateHome(heightAt);
  return {
    x: crate.x + (i % 2 ? 1 : -1) * (plane.span / 2 + 0.04),
    y: crate.y + 0.08 + plane.length / 2,
    z: crate.z + (Math.floor(i / 2) - (ROWS - 1) / 2) * pile.gap + 0.05,
  };
}
