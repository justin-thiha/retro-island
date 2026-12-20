import { expect, test } from 'vitest';
import { distanceToTrail } from './ground';
import { proceduralGround } from './procedural';
import { STOP_ORDER, STOPS } from './stops';

const ground = proceduralGround;

test('the trail runs from the fire to the summit on dry land', () => {
  const first = ground.trail[0]!;
  const last = ground.trail.at(-1)!;
  expect(ground.trail).toHaveLength(121);
  expect(first).toEqual({ x: STOPS.fire.x, z: STOPS.fire.z });
  expect(last.x).toBeCloseTo(STOPS.summit.x, 6);
  expect(last.z).toBeCloseTo(STOPS.summit.z, 6);
  expect(ground.trail.filter((p) => ground.isWater(p.x, p.z))).toEqual([]);
  for (const id of STOP_ORDER) expect(distanceToTrail(ground, STOPS[id].x, STOPS[id].z)).toBeLessThan(0.7);
});

test('colliders stand on land, clear of the trail, with some near the ridge', () => {
  expect(ground.colliders.length).toBeGreaterThanOrEqual(8);
  for (const c of ground.colliders) {
    expect(ground.isWater(c.x, c.z)).toBe(false);
    expect(distanceToTrail(ground, c.x, c.z)).toBeGreaterThan(c.r + 4);
  }
  const nearRidge = ground.colliders.filter((c) => Math.hypot(c.x - STOPS.ridge.x, c.z - STOPS.ridge.z) < 16);
  expect(nearRidge.length).toBeGreaterThanOrEqual(1);
});

test('the sea surrounds the island', () => {
  expect(ground.isWater(0, 110)).toBe(true);
  expect(ground.isWater(-110, 0)).toBe(true);
  expect(ground.isWater(STOPS.meadow.x, STOPS.meadow.z)).toBe(false);
});
