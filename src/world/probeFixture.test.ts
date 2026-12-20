import { expect, test } from 'vitest';
import type { Ground } from './ground/ground';
import { placeProbes, probeDistances } from './probeFixture';

test('?probes lists positive distances in dev builds only', () => {
  expect(probeDistances('?probes=3,6', true)).toEqual([3, 6]);
  expect(probeDistances('?probes=3,x,-1,2.5', true)).toEqual([3, 2.5]);
  expect(probeDistances('?probes=3,6', false)).toEqual([]);
  expect(probeDistances('?at=ridge', true)).toEqual([]);
});

test('probes sit straight ahead of the spawn at eye height', () => {
  const ground: Ground = { heightAt: () => 2, isWater: () => false, colliders: [], trail: [] };
  const [p] = placeProbes({ x: 10, z: 20, yaw: -Math.PI / 2 }, ground, [3]);
  expect(p!.id).toBe('probe-3');
  expect(p!.position.x).toBeCloseTo(13, 9);
  expect(p!.position.y).toBeCloseTo(3.5, 9);
  expect(p!.position.z).toBeCloseTo(20, 9);
});
