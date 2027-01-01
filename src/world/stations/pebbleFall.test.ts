import { expect, test } from 'vitest';
import { fallenMs, landsMs, pebbleGap, pebbleLift, stackOrder, wholeMs } from './pebbleFall';

/** When a pebble first reaches its place, to the millisecond. */
const landing = (nth: number, tallest: number) => Array.from({ length: 3_000 }, (_, ms) => ms).find((ms) => pebbleLift(nth, tallest, ms) === 0)!;

test('a pebble waits out of sight, falls 6 metres in a second, faster and faster, and stays', () => {
  expect(pebbleLift(0, 3, 259)).toBeNull();
  expect(pebbleLift(0, 3, 260)).toBe(6);
  expect(pebbleLift(0, 3, 760)).toBeCloseTo(4.5);
  expect(pebbleLift(0, 3, 1_260)).toBe(0);
  expect(pebbleLift(0, 3, 60_000)).toBe(0);
});

test('a stack lands bottom first, one at a time', () => {
  const lands = [0, 1, 2, 3].map((nth) => landing(nth, 4));
  expect(lands.slice(1).map((ms, i) => ms - lands[i]!)).toEqual([130, 130, 130]);
  expect([0, 1, 2, 3].map((nth) => landsMs(nth, 4))).toEqual(lands);
});

test('every tower keeps the same gap, which a tall one closes up so all is down in under 3 seconds', () => {
  expect([1, 5, 7].map(pebbleGap)).toEqual([130, 130, 130]);
  for (const tallest of [8, 12, 60]) {
    expect(pebbleGap(tallest) * (tallest - 1)).toBeCloseTo(Math.min(900, 130 * (tallest - 1)));
    expect(fallenMs(tallest)).toBeLessThan(3_000);
    expect(pebbleLift(tallest - 1, tallest, fallenMs(tallest) + 1e-6)).toBeCloseTo(0);
  }
});

test('order comes from the tallies alone', () => {
  const list = ['a', 'a', 'a', 'b', 'c', 'c'].map((theme) => ({ theme }));
  expect(stackOrder(list)).toEqual({ nth: [0, 1, 2, 0, 0, 1], tallest: 3 });
  expect(stackOrder([])).toEqual({ nth: [], tallest: 0 });
});

test('a pebble is drawn at rest in the same frame it counts as landed, on whichever tenth of a millisecond the close came', () => {
  const early = Array.from({ length: 2_000 }, (_, i) => (100_000 + i / 10) / 1_000).flatMap((closedAt) =>
    [0, 1, 2, 3].filter((nth) => {
      const lands = landsMs(nth, 4);
      const since = wholeMs(((closedAt * 1_000 + lands) / 1_000 - closedAt) * 1_000);
      return pebbleLift(nth, 4, since) !== 0 || since < lands;
    }),
  );
  expect(early).toEqual([]);
});
