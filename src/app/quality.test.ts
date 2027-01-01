import { describe, expect, test } from 'vitest';
import { type Device, firstStep, type Monitor, nextDue, onFrame, parseChoice, perfOverrides, recipe, type Recipe, startAs, type Step } from './quality';

const HIGH: Recipe = { dpr: 1.5, msaa: true, shadows: true, ink: true, smoke: true, oneTagOverlay: false, frameHz: null };
const LOW: Recipe = { dpr: 1, msaa: false, shadows: false, ink: false, smoke: false, oneTagOverlay: true, frameHz: 30 };
const STEPS: readonly Step[] = [0, 1, 2, 3, 4, 5];

describe('recipe', () => {
  test.each([6, 7])('High and Low are fixed at every step with %i players', (players) => {
    for (const step of STEPS) {
      expect(recipe('high', step, players)).toEqual(HIGH);
      expect(recipe('low', step, players)).toEqual(LOW);
    }
  });

  test('Auto gives up one thing a step, in order, and never its antialiasing or frame rate', () => {
    const small = { ...HIGH, dpr: 1, shadows: false };
    expect(STEPS.map((s) => recipe('auto', s, 6))).toEqual([HIGH, { ...HIGH, dpr: 1 }, small, small, { ...small, ink: false }, { ...small, ink: false }]);
    const big = { ...small, smoke: false, oneTagOverlay: true };
    expect(STEPS.map((s) => recipe('auto', s, 7))).toEqual([HIGH, { ...HIGH, dpr: 1 }, small, big, { ...big, ink: false }, { ...big, ink: false }]);
  });
});

const START: Monitor = { step: 0, slowSince: null, holdUntil: 0 };
const BIG_ROOM: Device = { players: 12, deviceDpr: 2 };

/** Readings of `frameMs` every 100 ms, from `from` up to and including `to`. */
function watch(m: Monitor, frameMs: number, from: number, to: number, device = BIG_ROOM): Monitor {
  for (let now = from; now <= to; now += 100) m = onFrame(m, frameMs, now, device);
  return m;
}

/** The steps Auto takes over `ms` of slow frames. */
function stepsTaken(device: Device, frameMs = 50, ms = 60_000): Step[] {
  const taken: Step[] = [];
  let m = START;
  for (let now = 0; now <= ms; now += 100) {
    const next = onFrame(m, frameMs, now, device);
    if (next.step !== m.step) taken.push(next.step);
    m = next;
  }
  return taken;
}

describe('onFrame', () => {
  test('1.9 s of slow frames does nothing, and 2 s steps once', () => {
    expect(watch(START, 40, 1000, 2900).step).toBe(0);
    expect(watch(START, 40, 1000, 3000).step).toBe(1);
  });

  test('one fast reading starts the slow spell over', () => {
    const almost = watch(START, 40, 0, 1900);
    const recovered = onFrame(almost, 16, 1950, BIG_ROOM);
    expect(watch(recovered, 40, 2000, 3900).step).toBe(0);
    expect(watch(recovered, 40, 2000, 4000).step).toBe(1);
  });

  test('slow frames in the 3 s after a step do not count toward the next', () => {
    const stepped = watch(START, 40, 0, 2000);
    expect(stepped.step).toBe(1);
    expect(watch(stepped, 40, 2100, 6900).step).toBe(1);
    expect(watch(stepped, 40, 2100, 7000).step).toBe(2);
  });

  test('fast frames never step back up', () => {
    const stepped = watch(START, 40, 0, 2000);
    expect(watch(stepped, 8, 2100, 120_000).step).toBe(1);
  });

  test('a browser held to 30 frames a second never steps', () => {
    expect(stepsTaken(BIG_ROOM, 1000 / 30)).toEqual([]);
  });

  test('steps that cannot help are skipped, and the fifth is the last', () => {
    expect(stepsTaken({ players: 7, deviceDpr: 2 })).toEqual([1, 2, 3, 4, 5]);
    expect(stepsTaken({ players: 6, deviceDpr: 2 })).toEqual([1, 2, 4, 5]);
    expect(stepsTaken({ players: 7, deviceDpr: 1 })).toEqual([2, 3, 4, 5]);
    expect(stepsTaken({ players: 6, deviceDpr: 1 })).toEqual([2, 4, 5]);
  });
});

test.each([60, 120, 144, 165])('a 30 Hz loop averages 30 frames a second on a %i Hz screen, jitter included', (display) => {
  let due = 0;
  let drawn = 0;
  for (let i = 0; i < display * 10; i++) {
    const next = nextDue(due, (i * 1000) / display + (i % 2 ? 0.3 : -0.3), 30);
    if (next === null) continue;
    due = next;
    drawn++;
  }
  expect(drawn / 10).toBeCloseTo(30, 0);
});

test('after a stall the 30 Hz loop does not rush to catch up', () => {
  const due = nextDue(100, 5000, 30)!;
  expect(nextDue(due, 5017, 30)).toBeNull();
});

test('only the four choices parse', () => {
  expect(['auto', 'high', 'low', 'board'].map(parseChoice)).toEqual(['auto', 'high', 'low', 'board']);
  expect([null, undefined, '', 'LOW', 3, {}].map(parseChoice)).toEqual([null, null, null, null, null, null]);
});

const FRESH = { quality: 'auto', fell: false, islandOnPhone: false } as const;

test.each([
  ['a new visitor', FRESH, null, false, 'auto'],
  ['a stored choice', { ...FRESH, quality: 'high' }, null, false, 'high'],
  ['a fall', { ...FRESH, fell: true }, null, false, 'low'],
  ['a stored choice after a fall', { ...FRESH, quality: 'high', fell: true }, null, false, 'high'],
  ['an Auto link after a fall', { ...FRESH, fell: true }, 'auto', false, 'auto'],
  ['a link over a stored choice', { ...FRESH, quality: 'high' }, 'board', false, 'board'],
  ['a phone that asked for the island, off a phone', { ...FRESH, islandOnPhone: true }, null, false, 'auto'],
  ['a new phone', FRESH, null, true, 'board'],
  ['a High link on a phone', FRESH, 'high', true, 'high'],
  ['an Auto link on a phone', FRESH, 'auto', true, 'auto'],
  ['a stored Low on a phone', { ...FRESH, quality: 'low' }, null, true, 'low'],
  ['a phone that asked for the island, whose browser once fell', { ...FRESH, fell: true, islandOnPhone: true }, null, true, 'auto'],
  ['a fall on a phone that has not asked again', { ...FRESH, fell: true }, null, true, 'board'],
  ['a phone that asked for the island', { ...FRESH, islandOnPhone: true }, null, true, 'auto'],
] as const)('%s: stored %o, link %s, phone %s starts as %s', (_, stored, link, phone, choice) => {
  expect(startAs(stored, link, phone)).toBe(choice);
});

test('perf overrides change only the levers the link names', () => {
  expect(perfOverrides('?quality=low&minute=3')).toEqual({});
  expect(perfOverrides('?dpr=0.5&aa=0&shadow=0&ink=0&smoke=0&tags=0&hz=0')).toEqual({ dpr: 0.5, msaa: false, shadows: false, ink: false, smoke: false, oneTagOverlay: true, frameHz: null });
  expect(perfOverrides('?dpr=wide&aa=1&shadow=')).toEqual({});
});

test('Auto on a phone draws Low from the start, whatever the step, and has one step left', () => {
  expect(firstStep('auto', true)).toBe(4);
  expect([firstStep('auto', false), firstStep('low', true), firstStep('high', true)]).toEqual([0, 0, 0]);
  expect(recipe('auto', 4, 12, true)).toBe(recipe('low', 0, 12));
  const phone = { players: 12, deviceDpr: 3, frameHz: 30 };
  const run = (ms: number) => {
    let m: Monitor = { step: 4, slowSince: null, holdUntil: 0 };
    for (let now = 0; now <= 2500; now += 250) m = onFrame(m, ms, now, phone);
    return m.step;
  };
  // Held to 30 Hz with a late frame now and then, and then too slow for it.
  expect(run(38)).toBe(4);
  expect(run(45)).toBe(5);
});
