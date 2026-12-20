import { describe, expect, test } from 'vitest';
import { STOPS } from './ground/stops';
import { signLayout } from './signLayout';

describe('signLayout', () => {
  test.each(Array.from({ length: 13 }, (_, n) => n))('%i signposts stand apart, inside the stop, facing its centre', (n) => {
    const spots = signLayout(n);
    expect(spots).toHaveLength(n);
    for (const s of spots) {
      expect(Math.hypot(s.x, s.z)).toBeLessThanOrEqual(STOPS.signs.r - 0.5);
      const len = Math.hypot(s.x, s.z);
      const facing = (Math.sin(s.ry) * -s.x + Math.cos(s.ry) * -s.z) / len;
      expect(facing).toBeCloseTo(1, 6);
    }
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        expect(Math.hypot(spots[i]!.x - spots[j]!.x, spots[i]!.z - spots[j]!.z)).toBeGreaterThanOrEqual(1.6);
      }
    }
  });
});
