import { describe, expect, test } from 'vitest';
import { spawnAt, step } from '../player/controller';
import type { Ground } from '../ground/ground';
import { eyeOf, EYE_HEIGHT, lookBy, lookDirection, MAX_LOOK_PITCH } from './firstPerson';
import { orbitDirection } from './rig';

const flat: Ground = { heightAt: () => 0, isWater: () => false, colliders: [], trail: [{ x: 0, z: 0 }] };

describe('facing', () => {
  test.each([0, -Math.PI / 4, 1.2, Math.PI])('at yaw %s W walks where the first-person camera looks', (yaw) => {
    const start = spawnAt(flat, 0, 0);
    const end = step(start, { forward: 1, right: 0, run: false, jump: false, yaw }, flat, 0.2, 'closed', null);
    const walked = { x: end.position.x, z: end.position.z };
    const len = Math.hypot(walked.x, walked.z);
    const dir = lookDirection({ yaw, pitch: 0 });
    expect(walked.x / len).toBeCloseTo(dir.x, 9);
    expect(walked.z / len).toBeCloseTo(dir.z, 9);
  });

  test.each([0, -Math.PI / 4, 2.5])('at yaw %s the orbit camera looks the same way as first person', (yaw) => {
    const behind = orbitDirection({ yaw, pitch: 0, distance: 10 });
    const dir = lookDirection({ yaw, pitch: 0 });
    expect(-behind.x).toBeCloseTo(dir.x, 9);
    expect(-behind.z).toBeCloseTo(dir.z, 9);
  });
});

describe('mouse look', () => {
  test('moving the mouse right turns right and moving it up looks up', () => {
    const look = { yaw: 0, pitch: 0 };
    const right = lookDirection(lookBy(look, 40, 0, 1));
    expect(right.x).toBeGreaterThan(0);
    expect(lookBy(look, 0, -40, 1).pitch).toBeGreaterThan(0);
  });

  test('sensitivity scales the turn', () => {
    const look = { yaw: 0, pitch: 0 };
    expect(lookBy(look, 100, 0, 2).yaw).toBeCloseTo(2 * lookBy(look, 100, 0, 1).yaw, 12);
  });

  test('pitch stops short of straight up and straight down', () => {
    expect(lookBy({ yaw: 0, pitch: 0 }, 0, -1e6, 3).pitch).toBe(MAX_LOOK_PITCH);
    expect(lookBy({ yaw: 0, pitch: 0 }, 0, 1e6, 3).pitch).toBe(-MAX_LOOK_PITCH);
    expect(MAX_LOOK_PITCH).toBeLessThan(Math.PI / 2);
  });

  test('yaw is unbounded so the player can spin freely', () => {
    expect(lookBy({ yaw: 0, pitch: 0 }, -1e4, 0, 1).yaw).toBeGreaterThan(2 * Math.PI);
  });
});

test('the eye sits 1.5 above the feet, inside the 1.6 tall capsule', () => {
  expect(eyeOf({ x: 2, y: 3, z: 4 })).toEqual({ x: 2, y: 3 + EYE_HEIGHT, z: 4 });
  expect(EYE_HEIGHT).toBeLessThan(1.6);
});
