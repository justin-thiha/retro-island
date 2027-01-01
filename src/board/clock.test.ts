import { describe, expect, test } from 'vitest';
import { readClock, remainingMs } from './clock';

describe('remainingMs', () => {
  test('idle shows the full duration whatever the clock says', () => {
    expect(remainingMs({ kind: 'idle', durationMs: 300_000 }, 9_999_999)).toBe(300_000);
  });

  test('paused shows the frozen remainder', () => {
    expect(remainingMs({ kind: 'paused', durationMs: 300_000, remainingMs: 42_000 }, 9_999_999)).toBe(42_000);
  });

  test('running counts down to endsAt', () => {
    const timer = { kind: 'running', durationMs: 300_000, endsAt: 100_000 } as const;
    expect(remainingMs(timer, 40_000)).toBe(60_000);
    expect(remainingMs(timer, 99_999)).toBe(1);
  });

  test('running goes negative once endsAt has passed', () => {
    expect(remainingMs({ kind: 'running', durationMs: 300_000, endsAt: 100_000 }, 160_000)).toBe(-60_000);
  });
});

describe('readClock', () => {
  test.each([
    [1, '0:01', false],
    [59_999, '1:00', false],
    [60_000, '1:00', false],
    [60_001, '1:01', false],
    [9_000, '0:09', false],
    [600_000, '10:00', false],
    [0, '0:00', true],
    [-999, '0:00', true],
    [-1_000, '0:01', true],
    [-65_000, '1:05', true],
  ])('%i ms reads %s, over %s', (ms, time, over) => {
    expect(readClock(ms)).toEqual({ time, over });
  });
});
