import { describe, expect, test } from 'vitest';
import { formatClock, remainingMs } from './clock';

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

  test('running clamps at zero once endsAt has passed', () => {
    expect(remainingMs({ kind: 'running', durationMs: 300_000, endsAt: 100_000 }, 160_000)).toBe(0);
  });
});

describe('formatClock', () => {
  test.each([
    [0, '0:00'],
    [-5_000, '0:00'],
    [1, '0:01'],
    [59_999, '1:00'],
    [60_000, '1:00'],
    [60_001, '1:01'],
    [9_000, '0:09'],
    [600_000, '10:00'],
  ])('%i ms reads %s', (ms, clock) => {
    expect(formatClock(ms)).toBe(clock);
  });
});
