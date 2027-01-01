import { describe, expect, test } from 'vitest';
import type { ActionId } from '../../retro/types';
import { islandGround } from '../ground/island';
import { STOPS } from '../ground/stops';
import type { PlayerMode } from '../player/controller';
import type { Flag } from './layout';
import { clothTurn, DWELL_S, FLAG_REACH, flagAt, spotAt, stand, STONES, stoneAt, stoneTop, type Standing } from './wrapUp';

describe('the stones', () => {
  test('stand apart, on land inside the summit, with nothing solid on them', () => {
    STONES.forEach((s, i) => {
      expect(stoneAt(s)).toBe(i);
      expect(Math.hypot(s.x - STOPS.summit.x, s.z - STOPS.summit.z)).toBeLessThan(STOPS.summit.r);
      expect(Math.abs(stoneTop(s, islandGround.heightAt) - islandGround.heightAt(s.x, s.z))).toBeLessThan(0.3);
    });
    expect(stoneAt(STOPS.summit)).toBeNull();
    expect(stoneAt({ x: (STONES[0]!.x + STONES[1]!.x) / 2, z: (STONES[0]!.z + STONES[1]!.z) / 2 })).toBeNull();
  });
});

describe('standing on a stone', () => {
  const after = (path: readonly (readonly [number | null, number, PlayerMode['kind']?])[], from: Standing | null) => {
    let was = from;
    let counted = 0;
    for (const [stone, seconds, mode = 'grounded'] of path)
      for (let t = 0; t < seconds; t += 0.1) {
        const step = stand(was, mode, stone, 0.1);
        was = step.now;
        if (step.counts) counted++;
      }
    return counted;
  };
  const off: Standing = { stone: null, seconds: 0, spent: false };

  test('counts once after the dwell, and again for each new step', () => {
    expect(after([[2, DWELL_S * 5]], off)).toBe(1);
    expect(after([[2, 1], [null, 0.2], [2, 1], [4, 1]], off)).toBe(3);
  });
  test('walking across does not count', () => {
    expect(after([[1, 0.3], [null, 0.2], [2, 0.3]], off)).toBe(0);
  });
  test('nor does being there already, until they step off and back on', () => {
    expect(after([[2, 5]], null)).toBe(0);
    expect(after([[2, 5], [null, 0.2], [2, 1]], null)).toBe(1);
  });
  test('nor does being put there: carried or thrown, then dropped onto it', () => {
    for (const put of ['carried', 'flung'] as const) expect(after([[2, 1, put], [2, 0.3, 'airborne'], [2, 5]], off)).toBe(0);
    expect(after([[null, 1], [2, 0.3, 'airborne'], [2, 1]], off)).toBe(1);
  });
});

test('a player is at the nearest flag in reach, or none', () => {
  const flag = (action: string, x: number, furled = false): Flag => ({ action: action as ActionId, kind: 'action', x, y: 0, z: 0, yaw: 0, furled });
  const flags = [flag('a', 0), flag('b', 2)];
  expect(flagAt({ x: 0.9, z: 0 }, flags)).toBe('a');
  expect(flagAt({ x: 1.1, z: 0 }, flags)).toBe('b');
  expect(flagAt({ x: 2 + FLAG_REACH + 0.1, z: 0 }, flags)).toBeNull();
  expect(spotAt({ x: 0.9, z: 0 }, flags, true)).toEqual({ at: 'flag', action: 'a' });
  // A draft takes no vote: the planted flag behind it is the one, or none.
  expect(flagAt({ x: 0.9, z: 0 }, [flag('draft', 0.9), ...flags].map((f) => ({ ...f, furled: f.action === 'draft' })))).toBe('a');
  expect(spotAt({ x: 0, z: 0 }, [flag('draft', 0, true)], true)).toBeNull();
});

test('a stone wins over a flag in reach, while the rating is open', () => {
  const stone = STONES[2]!;
  const flags = [{ action: 'a' as ActionId, ...stone, y: 0 } as Flag];
  expect(spotAt(stone, flags, true)).toEqual({ at: 'stone', index: 2 });
  expect(spotAt(stone, flags, false)).toEqual({ at: 'flag', action: 'a' });
  expect(spotAt(stone, [], false)).toBeNull();
});

describe('clothTurn', () => {
  // The cloth hangs along +x at a turn of 0, and a turn carries +x to (cos, -sin) in x, z. +x is over the head.
  const lean = (turn: number) => Math.cos(turn);
  const round = Array.from({ length: 72 }, (_, i) => (i * Math.PI) / 36);

  test('shows a face squarely to the camera and hangs clear of the head, wherever the camera is', () => {
    for (const a of round) {
      const turn = clothTurn(Math.sin(a), Math.cos(a), null);
      expect(Math.abs(Math.sin(turn) * Math.sin(a) + Math.cos(turn) * Math.cos(a))).toBeCloseTo(1);
      expect(lean(turn)).toBeLessThan(1e-9);
    }
  });

  test('does not flip back and forth while the camera trembles in line with the head', () => {
    const flips = [0.02, -0.02, 0.02, -0.02].map((e) => Math.PI / 2 + e);
    let was = clothTurn(Math.sin(flips[0]!), Math.cos(flips[0]!), null);
    for (const a of flips) {
      const now = clothTurn(Math.sin(a), Math.cos(a), was);
      expect(Math.cos(now - was)).toBeGreaterThan(0.9);
      was = now;
    }
  });

  test('never leans over the head by more than a little as the camera goes round, either way', () => {
    for (const path of [round, [...round].reverse()]) {
      let was: number | null = null;
      for (const a of [...path, ...path]) {
        was = clothTurn(Math.sin(a), Math.cos(a), was);
        expect(lean(was)).toBeLessThan(0.15);
      }
    }
  });
});
