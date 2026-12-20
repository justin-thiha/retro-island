import { describe, expect, test } from 'vitest';
import { ICEBREAKERS, shuffleIcebreaker } from './icebreakers';

describe('the icebreaker bank', () => {
  test('holds at least 40 distinct questions, each a question with no dash', () => {
    expect(ICEBREAKERS.length).toBeGreaterThanOrEqual(40);
    expect(new Set(ICEBREAKERS).size).toBe(ICEBREAKERS.length);
    for (const q of ICEBREAKERS) {
      expect(q, q).toMatch(/^[A-Z].*\?$/);
      expect(q, q).not.toMatch(/[‒-―]/);
    }
  });

  test('shuffle never offers the question already in the field', () => {
    const first = ICEBREAKERS[0]!;
    for (const r of [0, 0.5, 0.999]) expect(shuffleIcebreaker(first, () => r)).not.toBe(first);
    expect(shuffleIcebreaker('  ', () => 0)).toBe(first);
  });

  test('shuffle reaches every question', () => {
    const seen = new Set(Array.from({ length: ICEBREAKERS.length - 1 }, (_, i) => shuffleIcebreaker(ICEBREAKERS[0]!, () => (i + 0.5) / (ICEBREAKERS.length - 1))));
    expect(seen.size).toBe(ICEBREAKERS.length - 1);
  });
});
