import { describe, expect, test } from 'vitest';
import { GAP_MS, INTERP_DELAY_MS, SnapshotBuffer, type MutablePose } from './interpolate';
import type { PlayerId } from '../retro/types';

const A = 'AAAAAAAAAAAA' as PlayerId;
const B = 'BBBBBBBBBBBB' as PlayerId;
// Server clock runs 10 000 ms ahead of the client clock, with zero network delay.
const SKEW = 10_000;
const at = (serverT: number) => serverT - SKEW;
const renderAt = (serverT: number) => at(serverT) + INTERP_DELAY_MS;
const out = (): MutablePose => ({ x: Number.NaN, y: Number.NaN, z: Number.NaN, ry: Number.NaN, moving: false });
const p = (id: PlayerId, x: number, ry = 0, moving = true) => ({ id, x, y: 0, z: 0, ry, moving });

function buffer(...samples: [serverT: number, x: number, ry?: number][]) {
  const b = new SnapshotBuffer();
  for (const [t, x, ry] of samples) b.push(t, at(t), [p(A, x, ry)]);
  return b;
}

describe('SnapshotBuffer', () => {
  test('no sample: nothing to draw', () => {
    expect(new SnapshotBuffer().sample(A, 0, out())).toBe(false);
  });

  test('a single sample is held at every render time', () => {
    const b = buffer([20_000, 3]);
    for (const t of [19_000, 20_000, 25_000]) {
      const o = out();
      expect(b.sample(A, renderAt(t), o)).toBe(true);
      expect(o.x).toBe(3);
    }
  });

  test('renders 100 ms in the past, halfway between two samples at the midpoint', () => {
    const b = buffer([20_000, 0], [20_100, 2]);
    const o = out();
    b.sample(A, at(20_050) + INTERP_DELAY_MS, o);
    expect(o.x).toBeCloseTo(1);
  });

  test('holds the newest pose past the end, never extrapolating', () => {
    const b = buffer([20_000, 0], [20_100, 2]);
    const o = out();
    b.sample(A, renderAt(21_000), o);
    expect(o.x).toBe(2);
  });

  test('before the first sample holds the first', () => {
    const b = buffer([20_000, 5], [20_100, 6]);
    const o = out();
    b.sample(A, renderAt(19_000), o);
    expect(o.x).toBe(5);
  });

  test('yaw interpolates along the shortest arc across the wrap', () => {
    const b = buffer([20_000, 0, 3.0], [20_100, 0, -3.0]);
    const o = out();
    b.sample(A, renderAt(20_050), o);
    expect(Math.abs(o.ry)).toBeGreaterThan(3.0);
  });

  test('a pause longer than the gap inserts a hold, so the player does not glide across it', () => {
    const b = buffer([20_000, 0], [20_000 + GAP_MS + 1000, 10]);
    const o = out();
    b.sample(A, renderAt(20_600), o);
    expect(o.x).toBe(0);
  });

  test('a late, jittered arrival does not move the clock: the least-delayed arrival wins', () => {
    const b = new SnapshotBuffer();
    b.push(20_000, at(20_000), [p(A, 0)]);
    b.push(20_100, at(20_100) + 80, [p(A, 2)]);
    const o = out();
    b.sample(A, renderAt(20_050), o);
    expect(o.x).toBeCloseTo(1);
  });

  test('players are independent and forget removes one', () => {
    const b = new SnapshotBuffer();
    b.push(20_000, at(20_000), [p(A, 1), p(B, 7)]);
    b.forget(A);
    expect(b.sample(A, renderAt(20_000), out())).toBe(false);
    const o = out();
    expect(b.sample(B, renderAt(20_000), o)).toBe(true);
    expect(o.x).toBe(7);
  });
});
