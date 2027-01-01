import { describe, expect, test } from 'vitest';
import type { NotesStatement } from '../../retro/notes';
import { averages, compare, outline, RADIUS, spot } from './shape';

const said = (text: string, sum: number, n = 4): NotesStatement => ({ text, total: { sum, n } });
const few = (text: string): NotesStatement => ({ text, total: 'too few' });

describe('the radar', () => {
  test('the first axis points up, and a 5 reaches the outer ring', () => {
    const top = spot(0, 5, 5);
    expect([top.x, top.y].map((v) => Math.round(v))).toEqual([0, -RADIUS]);
    expect(Math.hypot(...Object.values(spot(3, 7, 2.5)))).toBeCloseTo(RADIUS / 2);
  });

  test('a full set of averages draws one closed outline', () => {
    const { d, whole } = outline(averages([said('a', 16), said('b', 8), said('c', 20), said('d', 4), said('e', 12)]));
    expect(whole).toBe(true);
    expect(d.match(/[MLZ]/g)?.join('')).toBe('MLLLLZ');
  });

  test('a statement with too few answers breaks the outline instead of drawing a value for it', () => {
    const { d, whole } = outline(averages([said('a', 16), few('b'), said('c', 20), said('d', 4), said('e', 12)]));
    expect(whole).toBe(false);
    // c to d, d to e, e to a: nothing touches b.
    expect(d.match(/[MLZ]/g)?.join('')).toBe('MLMLML');
    expect(outline(averages([few('a'), said('b', 8), few('c'), few('d'), few('e')])).d).toBe('');
  });
});

describe('compare', () => {
  test('matches last retro by the words in any case, and keeps what only one of them had', () => {
    const rows = compare([said('We have fun', 16), said('New', 8)], [said('we have FUN', 12), said('Old', 4)]);
    expect(rows).toEqual([
      { text: 'We have fun', now: said('We have fun', 16), last: said('we have FUN', 12) },
      { text: 'New', now: said('New', 8), last: null },
      { text: 'Old', now: null, last: said('Old', 4) },
    ]);
  });
});
