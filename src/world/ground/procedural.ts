import { CatmullRomCurve3, Vector3 } from 'three';
import type { Collider, Ground, TrailPoint } from './ground';
import { heightAt, isWater, STOP_LIST } from './height';
import { STOP_ORDER, STOPS } from './stops';

function buildTrail(): TrailPoint[] {
  const curve = new CatmullRomCurve3(
    STOP_ORDER.map((id) => new Vector3(STOPS[id].x, 0, STOPS[id].z)),
  );
  return curve.getSpacedPoints(120).map((p) => ({ x: p.x, z: p.z }));
}

export function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clearOfPaths(trail: readonly TrailPoint[], x: number, z: number, pad: number): boolean {
  return (
    STOP_LIST.every((s) => Math.hypot(x - s.x, z - s.z) >= s.r * 1.5 + pad) &&
    trail.every((p) => Math.hypot(x - p.x, z - p.z) >= 5 + pad)
  );
}

// Two boulders flank the ridge stop on either side of the trail, so the camera has
// something to hit on the way up the mountain.
const RIDGE_BOULDERS: readonly Collider[] = [
  { x: 41, z: -16, r: 2.4 },
  { x: 20, z: -36, r: 2.4 },
];

function buildColliders(trail: readonly TrailPoint[]): Collider[] {
  const random = mulberry32(11);
  const out: Collider[] = [...RIDGE_BOULDERS];
  for (let guard = 0; out.length < 16 && guard < 4000; guard++) {
    const x = (random() - 0.5) * 180;
    const z = (random() - 0.5) * 180;
    const r = 1.2 + random() * 1.4;
    const h = heightAt(x, z);
    if (h > 1.4 && h < 24 && clearOfPaths(trail, x, z, r)) out.push({ x, z, r });
  }
  return out;
}

const trail = buildTrail();

export const proceduralGround: Ground = {
  heightAt,
  isWater,
  colliders: buildColliders(trail),
  trail,
};
