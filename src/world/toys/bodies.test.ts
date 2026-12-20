import { describe, expect, test } from 'vitest';
import { INITIAL_INPUT } from '../../app/inputMode';
import type { PlayerId } from '../../retro/types';
import { RIDE_HEIGHT } from '../../toys/stack';
import { aimedPlayer, isBusy, LANDED_GRACE_MS, riderFeet, stackHeads } from './bodies';

const [A, B, C, D] = ['aaaaaaaaaaaa', 'bbbbbbbbbbbb', 'cccccccccccc', 'dddddddddddd'] as PlayerId[];
const riders = new Map<PlayerId, PlayerId>([[C!, B!], [B!, A!]]);
const feet: Record<string, { x: number; y: number; z: number }> = { [A!]: { x: 0, y: 1, z: 0 }, [D!]: { x: 4, y: 0, z: 0 } };
const feetOf = (p: PlayerId) => feet[p] ?? null;

test('every rider is drawn above its base, whoever draws it', () => {
  expect(riderFeet(riders, C!, feetOf)).toEqual({ x: 0, y: 1 + 2 * RIDE_HEIGHT, z: 0 });
  expect(riderFeet(riders, B!, () => null)).toBeNull();
});

test('climbable roofs are the tops of other stacks, one roof above the top', () => {
  const heads = stackHeads(riders, [A!, B!, C!, D!], D!, null, feetOf);
  expect(heads).toEqual([{ top: C, at: { x: 0, y: 1 + 3 * RIDE_HEIGHT, z: 0 } }]);
  expect(stackHeads(riders, [A!, B!, C!, D!], A!, null, feetOf).map((h) => h.top)).toEqual([D]);
});

test('the player just left is not climbable until the rider lands; other stacks still are', () => {
  const pair = new Map<PlayerId, PlayerId>([[B!, A!]]);
  expect(stackHeads(pair, [A!, B!, D!], C!, B!, feetOf).map((h) => h.top)).toEqual([D]);
  expect(stackHeads(pair, [A!, B!, D!], C!, null, feetOf).map((h) => h.top)).toEqual([B, D]);
});

describe('busy', () => {
  test('free only in explore, on foot, after the landing grace', () => {
    expect(isBusy(INITIAL_INPUT, 'grounded', Infinity)).toBe(false);
    expect(isBusy({ mode: 'explore', locked: true }, 'airborne', Infinity)).toBe(false);
    expect(isBusy({ mode: 'explore', locked: true }, 'diving', Infinity)).toBe(true);
    expect(isBusy({ mode: 'typing', from: 'explore' }, 'grounded', Infinity)).toBe(true);
    expect(isBusy({ mode: 'board' }, 'grounded', Infinity)).toBe(true);
    expect(isBusy(INITIAL_INPUT, 'respawning', Infinity)).toBe(true);
    expect(isBusy(INITIAL_INPUT, 'flung', Infinity)).toBe(true);
    expect(isBusy(INITIAL_INPUT, 'grounded', LANDED_GRACE_MS - 1)).toBe(true);
  });
});

describe('aimedPlayer', () => {
  const bodies = [
    { id: A!, feet: { x: 0, y: 0, z: -3 } },
    { id: B!, feet: { x: 0, y: 0, z: -6 } },
  ];
  const eye = { x: 0, y: 1, z: 0 };

  test('the nearest body on the look ray within reach', () => {
    expect(aimedPlayer(eye, { x: 0, y: 0, z: -1 }, bodies, 4)).toEqual({ id: A, distance: expect.closeTo(2.55, 2) });
    expect(aimedPlayer(eye, { x: 0, y: 0, z: -1 }, bodies.slice(1), 4)).toBeNull();
  });

  test('a look that passes beside or over the body misses', () => {
    expect(aimedPlayer(eye, { x: 0.6, y: 0, z: -0.8 }, bodies, 4)).toBeNull();
    expect(aimedPlayer(eye, { x: 0, y: 0.6, z: -0.8 }, bodies, 4)).toBeNull();
  });

  test('looking down onto a short player hits the top of the head', () => {
    const tall = { x: 0, y: 3, z: 0 };
    const dir = { x: 0, y: -0.8, z: -0.6 };
    expect(aimedPlayer(tall, dir, [{ id: A!, feet: { x: 0, y: 0, z: -1.8 } }], 4)?.id).toBe(A);
  });
});
