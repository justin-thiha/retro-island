// The cave on the ridge and the log benches round the discussion, placed from
// look.json. Pure, so the ground's colliders and the fixtures share one placement.

import look from '../../../art/island/look.json';
import type { Collider } from '../ground/ground';
import { STOPS } from '../ground/stops';

const C = look.stations.ridge.cave;

export interface Cave extends Collider {
  readonly yaw: number;
  readonly scale: readonly [number, number, number];
}

/** The rock's centre and footprint in world space; the mouth sits on its trail side. */
export const CAVE: Cave = {
  x: STOPS.ridge.x + C.x,
  z: STOPS.ridge.z + C.z,
  r: C.r,
  yaw: C.yaw,
  scale: C.scale as [number, number, number],
};

/** How far in front of the rock's centre the dark mouth stands, along its yaw. */
export const MOUTH_AHEAD = 3;

const BENCHES = 7;
const BENCH_RING = 10.5;
const BENCH_CLEARANCE = 1;

/** The bench arc round the ridge, less any bench the cave rock would stand on. */
export function ridgeBenches(): { x: number; z: number; yaw: number }[] {
  const { x, z } = STOPS.ridge;
  return Array.from({ length: BENCHES }, (_, i) => {
    const a = Math.PI * 0.1 + (i / (BENCHES - 1)) * Math.PI * 0.9;
    return { x: x + Math.cos(a) * BENCH_RING, z: z - Math.sin(a) * BENCH_RING + 3, yaw: a + Math.PI / 2 };
  }).filter((b) => Math.hypot(b.x - CAVE.x, b.z - CAVE.z) > CAVE.r + BENCH_CLEARANCE);
}
