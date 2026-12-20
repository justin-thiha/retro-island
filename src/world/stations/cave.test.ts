import { expect, test } from 'vitest';
import { distanceToTrail, nearestTrailPoint } from '../ground/ground';
import { islandGround } from '../ground/island';
import { STOP_LIST } from '../ground/height';
import { STOPS } from '../ground/stops';
import { CAVE, MOUTH_AHEAD, ridgeBenches } from './cave';
import { CRYSTAL } from './station';

const ridge = STOP_LIST.find((s) => s.x === STOPS.ridge.x && s.z === STOPS.ridge.z)!;

test('the cave rock stands beside the trail, clear of the stepping stones, and blocks the player', () => {
  // The trail stones stand within half a metre of the trail line; four metres stay free past the rock.
  expect(distanceToTrail(islandGround, CAVE.x, CAVE.z)).toBeGreaterThan(CAVE.r + 4);
  expect(islandGround.colliders).toContainEqual({ x: CAVE.x, z: CAVE.z, r: CAVE.r });
});

test('it is on the far side of the trail from the crystal, its mouth turned to the trail', () => {
  const i = islandGround.trail.indexOf(nearestTrailPoint(islandGround, CAVE.x, CAVE.z));
  const [p, q] = [islandGround.trail[i]!, islandGround.trail[i + 1]!];
  const side = (x: number, z: number) => Math.sign((q.x - p.x) * (z - p.z) - (q.z - p.z) * (x - p.x));
  expect(side(CAVE.x, CAVE.z)).toBe(-side(CRYSTAL.position.x, CRYSTAL.position.z));
  const mouth = { x: CAVE.x + Math.sin(CAVE.yaw) * MOUTH_AHEAD, z: CAVE.z + Math.cos(CAVE.yaw) * MOUTH_AHEAD };
  expect(distanceToTrail(islandGround, mouth.x, mouth.z)).toBeLessThan(distanceToTrail(islandGround, CAVE.x, CAVE.z));
});

test('it sits on the ridge mound, and no bench stands inside it', () => {
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    expect(Math.abs(islandGround.heightAt(CAVE.x + Math.cos(a) * CAVE.r, CAVE.z + Math.sin(a) * CAVE.r) - ridge.h)).toBeLessThan(1.5);
  }
  const benches = ridgeBenches();
  expect(benches.length).toBeGreaterThanOrEqual(5);
  for (const b of benches) expect(Math.hypot(b.x - CAVE.x, b.z - CAVE.z)).toBeGreaterThan(CAVE.r + 1);
});
