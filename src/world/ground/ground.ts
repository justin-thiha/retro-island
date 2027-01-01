import { STOPS } from './stops';

export interface Collider {
  readonly x: number;
  readonly z: number;
  readonly r: number;
}

export interface TrailPoint {
  readonly x: number;
  readonly z: number;
}

export interface Ground {
  heightAt(x: number, z: number): number;
  isWater(x: number, z: number): boolean;
  readonly colliders: readonly Collider[];
  readonly trail: readonly TrailPoint[];
}

// Colliders are vertical cylinders this tall above the ground at their centre.
export const COLLIDER_HEIGHT = 4;

export function nearestTrailPoint(ground: Ground, x: number, z: number): TrailPoint {
  const [first, ...rest] = ground.trail;
  if (!first) throw new Error('ground has an empty trail');
  let best = first;
  let bestD = Math.hypot(x - first.x, z - first.z);
  for (const p of rest) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < bestD) {
      best = p;
      bestD = d;
    }
  }
  return best;
}

export function distanceToTrail(ground: Ground, x: number, z: number): number {
  const p = nearestTrailPoint(ground, x, z);
  return Math.hypot(x - p.x, z - p.z);
}

export interface TrailStone {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

// The trail ends at the fire; stones stop short of the ring, as in the station study.
const FIRE_CLEARANCE = 3.4;

/** The stepping stones, on alternate sides of the trail's line. */
export function trailStones(trail: readonly TrailPoint[]): TrailStone[] {
  return trail
    .filter((p) => Math.hypot(p.x - STOPS.fire.x, p.z - STOPS.fire.z) > FIRE_CLEARANCE)
    .map((p, i) => ({ x: p.x + (i % 2 ? 0.5 : -0.5), z: p.z, radius: 0.8 * (0.8 + ((i * 37) % 10) / 25) }));
}
