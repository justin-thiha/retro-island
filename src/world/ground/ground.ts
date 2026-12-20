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
