import type { InputState } from '../../app/inputMode';
import type { PlayerId } from '../../retro/types';
import { baseOf, depthOf, type Head, ridePoint, type Riders, riderOf } from '../../toys/stack';
import type { PlayerMode } from '../player/controller';
import type { Vec3 } from '../vec3';

/** Where a carried player's feet are drawn, on every client: above its base's feet as that client draws them. */
export function riderFeet(riders: Riders, rider: PlayerId, feetOf: (base: PlayerId) => Vec3 | null): Vec3 | null {
  const base = baseOf(riders, rider);
  const at = feetOf(base);
  return at ? ridePoint(at, depthOf(riders, rider)) : null;
}

/**
 * The roof of every stack top except those in `self`'s own stack, for climbing. `left` is the
 * player `self` just came off and has not landed since: climbing back would undo the throw.
 */
export function stackHeads(riders: Riders, players: readonly PlayerId[], self: PlayerId, left: PlayerId | null, feetOf: (base: PlayerId) => Vec3 | null): Head[] {
  const out: Head[] = [];
  for (const top of players) {
    if (top === left || riderOf(riders, top) !== null) continue;
    const base = baseOf(riders, top);
    if (base === self) continue;
    const at = feetOf(base);
    if (at) out.push({ top, at: ridePoint(at, depthOf(riders, top) + 1) });
  }
  return out;
}

/** Just-landed players stay out of reach this long (the prompt's three seconds). */
export const LANDED_GRACE_MS = 3000;

/** Not grabbable: typing or on the board, respawning, in flight, diving into the whirlpool, or within the grace after a landing. */
export function isBusy(input: InputState, mode: PlayerMode['kind'], sinceLandingMs: number): boolean {
  return input.mode !== 'explore' || mode === 'respawning' || mode === 'flung' || mode === 'diving' || sinceLandingMs < LANDED_GRACE_MS;
}

/** A body for aiming: an upright cylinder from the feet. */
export const BODY_RADIUS = 0.45;
export const BODY_HEIGHT = 1.35;

export interface AimedPlayer {
  readonly id: PlayerId;
  readonly distance: number;
}

/**
 * The nearest body the look ray enters within reach. Geometric, not a mesh raycast:
 * the house-heads are skinned and the cylinder is what a grab means anyway.
 */
export function aimedPlayer(
  eye: Vec3,
  dir: Vec3,
  bodies: readonly { readonly id: PlayerId; readonly feet: Vec3 }[],
  reach: number,
): AimedPlayer | null {
  let best: AimedPlayer | null = null;
  for (const { id, feet } of bodies) {
    const t = enterCylinder(eye, dir, feet);
    if (t === null || t > reach || (best && t >= best.distance)) continue;
    best = { id, distance: t };
  }
  return best;
}

function enterCylinder(o: Vec3, d: Vec3, feet: Vec3): number | null {
  const ox = o.x - feet.x, oz = o.z - feet.z;
  const a = d.x * d.x + d.z * d.z;
  const b = 2 * (ox * d.x + oz * d.z);
  const c = ox * ox + oz * oz - BODY_RADIUS * BODY_RADIUS;
  const inY = (t: number) => {
    const y = o.y + d.y * t;
    return y >= feet.y && y <= feet.y + BODY_HEIGHT;
  };
  if (c <= 0 && inY(0)) return 0;
  if (a < 1e-9) return null;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  if (t >= 0 && inY(t)) return t;
  // Looking down onto the top cap.
  if (d.y < 0) {
    const tc = (feet.y + BODY_HEIGHT - o.y) / d.y;
    const x = o.x + d.x * tc - feet.x, z = o.z + d.z * tc - feet.z;
    if (tc >= 0 && x * x + z * z <= BODY_RADIUS * BODY_RADIUS) return tc;
  }
  return null;
}
