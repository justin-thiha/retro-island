import { describe, expect, test } from 'vitest';
import type { Histogram, MoodView } from '../retro/project';
import { MOODS } from '../retro/types';
import { blaze, drawnLogs, ELSEWHERE, flying, MAX_LOGS, nextFire, pile, stacks, startOf } from './campfire';

const open = (logged: number, mine: MoodView['mine'] = null): MoodView => ({ kind: 'open', logged, mine });
const closed = (histogram: Histogram | null, mine: MoodView['mine'] = null): MoodView => ({ kind: 'closed', histogram, mine });

describe('blaze', () => {
  test.each([
    [0, 4, 0],
    [1, 4, 0.25],
    [4, 4, 1],
    [5, 4, 1],
    [0, 0, 0],
    [2, 0, 0],
  ])('%i logged of %i burns at %f', (logged, everyone, level) => {
    expect(blaze(logged, everyone)).toBe(level);
  });
});

describe('stacks', () => {
  const spreads: Histogram[] = [[0, 0, 1, 1, 1], [3, 0, 0, 0, 0], [1, 2, 3, 4, 6], [0, 5, 0, 1, 2], [4, 4, 4, 4, 8]];

  test.each(spreads.map((h) => [h]))('%j puts as many logs on each stack as people logged that mood', (h) => {
    const to = stacks(h);
    expect(MOODS.map((m) => to.filter((x) => x === m).length)).toEqual([...h]);
  });

  test('the same histogram always gives the same stacks', () => {
    for (const h of spreads) expect(stacks(h)).toEqual(stacks([...h]));
  });

  test('the first log, and the last, go to the lowest mood no more often than chance', () => {
    const all: Histogram[] = [];
    for (let a = 0; a <= 6; a++) for (let b = 0; a + b <= 6; b++) for (let c = 0; a + b + c <= 6; c++) for (let d = 0; a + b + c + d <= 6; d++) all.push([a, b, c, d, 6 - a - b - c - d]);
    for (const at of [0, 5]) {
      let hits = 0;
      let chance = 0;
      for (const h of all) {
        const lowest = MOODS.find((m) => h[m] > 0)!;
        hits += stacks(h)[at] === lowest ? 1 : 0;
        chance += h[lowest] / 6;
      }
      expect(Math.abs(hits - chance) / all.length).toBeLessThan(0.1);
    }
  });

  test('nobody logged, no stacks; past the cap the logs are shared out in proportion', () => {
    expect(stacks([0, 0, 0, 0, 0])).toEqual([]);
    const to = stacks([24, 0, 0, 0, 24]);
    expect(to).toHaveLength(MAX_LOGS);
    expect(to.filter((m) => m === 0)).toHaveLength(12);
  });
});

describe('the fire across views', () => {
  test('a first view moves nothing, and a view that changes nothing is the same fire', () => {
    const fire = nextFire(null, open(3, 2));
    expect(drawnLogs(fire)).toBe(3);
    expect(nextFire(fire, open(3, 2))).toBe(fire);
  });

  test('logs that arrive in one view fly together, the own one among them', () => {
    const was = nextFire(null, open(1));
    const now = nextFire(was, open(4, 0));
    expect(flying(was, now)).toEqual([1, 2, 3]);
    expect(now.slot).toBe(3);
  });

  test('a change of mood moves the own log only, and adds none', () => {
    const mine = nextFire(nextFire(null, open(0)), open(1, 0));
    const more = nextFire(mine, open(3, 0));
    const changed = nextFire(more, open(3, 4));
    expect(drawnLogs(changed)).toBe(3);
    expect(flying(more, changed)).toEqual([0]);
  });

  test('past the cap an own log still lands, and the drawn logs stay at the cap', () => {
    const was = nextFire(null, open(30));
    const now = nextFire(was, open(31, 1));
    expect(drawnLogs(now)).toBe(MAX_LOGS);
    expect(flying(was, now)).toEqual([MAX_LOGS - 1]);
  });

  test('closing with a histogram moves no log in from outside', () => {
    const was = nextFire(null, open(3, 2));
    expect(flying(was, nextFire(was, closed([0, 0, 1, 1, 1], 2)))).toEqual([]);
  });

  test('closing without a histogram keeps the count already seen, through a remount too; a reload then knows none', () => {
    const was = nextFire(null, open(2, 1));
    expect(nextFire(was, closed(null, 1), 2).logged).toBe(2);
    expect(nextFire(null, closed(null, 1), 2).logged).toBe(2);
    expect(nextFire(null, closed(null, 1)).logged).toBeNull();
  });
});

test('every log but the own one starts from the same point, whatever the own one did', () => {
  const now = nextFire(nextFire(null, open(0)), open(4, 2));
  const tossed = { x: 120, y: 60 };
  expect([0, 1, 2, 3].map((slot) => startOf(now, slot, tossed))).toEqual([ELSEWHERE, ELSEWHERE, ELSEWHERE, tossed]);
  expect(startOf(now, 3, null)).toEqual(ELSEWHERE);
});

test('no two logs lie in the same place on the pile', () => {
  const places = Array.from({ length: MAX_LOGS }, (_, slot) => `${pile(slot).x},${pile(slot).y}`);
  expect(new Set(places).size).toBe(MAX_LOGS);
});
