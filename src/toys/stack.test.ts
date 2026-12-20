import { describe, expect, test } from 'vitest';
import type { PlayerId } from '../retro/types';
import {
  above,
  baseOf,
  climbTarget,
  depthOf,
  mountOf,
  PLAYER_THROW_SPEED_MAX,
  playerThrowVelocity,
  RIDE_HEIGHT,
  ridePoint,
  riderOf,
  stackSize,
  topOf,
  wriggle,
  WRIGGLE_PRESSES,
  WRIGGLE_WINDOW_MS,
} from './stack';

const [A, B, C, D] = ['aaaaaaaaaaaa', 'bbbbbbbbbbbb', 'cccccccccccc', 'dddddddddddd'] as PlayerId[];
// C on B on A; D stands alone.
const tower = new Map<PlayerId, PlayerId>([[C!, B!], [B!, A!]]);

describe('a stack of players', () => {
  test('reads base, depth and top from any member', () => {
    for (const p of [A!, B!, C!]) {
      expect(baseOf(tower, p)).toBe(A);
      expect(topOf(tower, p)).toBe(C);
      expect(stackSize(tower, p)).toBe(3);
    }
    expect([depthOf(tower, A!), depthOf(tower, B!), depthOf(tower, C!)]).toEqual([0, 1, 2]);
    expect(above(tower, B!)).toEqual([B, C]);
    expect(mountOf(tower, B!)).toBe(A);
    expect(riderOf(tower, A!)).toBe(B);
    expect(riderOf(tower, C!)).toBeNull();
  });

  test('a lone player is its own base and top', () => {
    expect(baseOf(tower, D!)).toBe(D);
    expect(topOf(tower, D!)).toBe(D);
    expect(depthOf(tower, D!)).toBe(0);
  });

  test('riders sit one roof apart straight above the base', () => {
    expect(ridePoint({ x: 1, y: 2, z: 3 }, 2)).toEqual({ x: 1, y: 2 + 2 * RIDE_HEIGHT, z: 3 });
  });
});

test('a player throw follows the look, lifted, under the server limit', () => {
  const v = playerThrowVelocity({ x: 0, y: 0, z: -1 });
  expect(v.z).toBeLessThan(0);
  expect(v.y).toBeGreaterThan(0);
  expect(Math.hypot(v.x, v.y, v.z)).toBeLessThanOrEqual(PLAYER_THROW_SPEED_MAX);
});

describe('wriggling free', () => {
  test(`${WRIGGLE_PRESSES} presses inside the window break free`, () => {
    let presses: number[] = [];
    const results = [0, 300, 600, 900, 1200].map((t) => {
      const r = wriggle(presses, t);
      presses = r.presses;
      return r.free;
    });
    expect(results).toEqual([false, false, false, false, true]);
  });

  test('presses spread wider than the window do not', () => {
    let presses: number[] = [];
    let free = false;
    for (let i = 0; i < 10; i++) {
      const r = wriggle(presses, i * (WRIGGLE_WINDOW_MS / 4 + 10));
      presses = r.presses;
      free ||= r.free;
    }
    expect(free).toBe(false);
  });
});

describe('climbing onto a stack', () => {
  const heads = [{ top: C!, at: { x: 0, y: 3.75, z: 0 } }, { top: D!, at: { x: 5, y: 1.25, z: 0 } }];

  test('feet coming down onto a roof climb onto the top of that stack', () => {
    expect(climbTarget({ x: 0.3, y: 4, z: 0.2 }, { x: 0.3, y: 3.8, z: 0.2 }, heads)).toBe(C);
    expect(climbTarget({ x: 5, y: 1.4, z: 0 }, { x: 5, y: 1.1, z: 0 }, heads)).toBe(D);
  });

  test('a slow frame that carries the feet from well above to well below the roof still climbs', () => {
    expect(climbTarget({ x: 5, y: 2.4, z: 0 }, { x: 5, y: 0.2, z: 0 }, heads)).toBe(D);
  });

  test('rising feet, wide feet or feet that were already below the roof do not', () => {
    expect(climbTarget({ x: 0, y: 3.6, z: 0 }, { x: 0, y: 3.8, z: 0 }, heads)).toBeNull();
    expect(climbTarget({ x: 1.2, y: 4, z: 0 }, { x: 1.2, y: 3.8, z: 0 }, heads)).toBeNull();
    expect(climbTarget({ x: 0, y: 2.8, z: 0 }, { x: 0, y: 2.5, z: 0 }, heads)).toBeNull();
  });
});
