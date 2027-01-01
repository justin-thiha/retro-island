import { describe, expect, test } from 'vitest';
import type { PreviousAction, PrevId, PrevStatus } from '../../../retro/types';
import { markChanges, nextUnmarked, trail, walk } from './trail';

const id = (n: number) => `prev-${n}` as PrevId;
const open: PrevStatus = { kind: 'open' };
const done: PrevStatus = { kind: 'done' };
const carried: PrevStatus = { kind: 'carried' };
const rescoped = (outcome: string): PrevStatus => ({ kind: 'rescoped', outcome, ownerHint: '', due: null });
const posts = (...statuses: PrevStatus[]): PreviousAction[] => statuses.map((status, i) => ({ id: id(i), text: `Action ${i}`, ownerHint: '', due: '', kind: 'action', waited: 0, status }));

const COUNTS = [0, 1, 4, 5, 12];
const WIDTHS = [350, 688, 1360];
const layouts = COUNTS.flatMap((count) => WIDTHS.map((width) => [count, width] as const));

describe('trail', () => {
  test.each(layouts)('%i posts in %i px stand inside the scene, below the summit, without overlapping', (count, width) => {
    const { spots, height, postWidth, postHeight, summit } = trail(count, width);
    expect(spots).toHaveLength(count);
    for (const s of spots) {
      expect(s.x - postWidth / 2).toBeGreaterThanOrEqual(0);
      expect(s.x + postWidth / 2).toBeLessThanOrEqual(width);
      expect(s.y - postHeight).toBeGreaterThan(summit.y);
      expect(s.y).toBeLessThan(height);
    }
    spots.forEach((a, i) =>
      spots.slice(i + 1).forEach((b) => {
        expect(Math.abs(a.x - b.x) >= postWidth || Math.abs(a.y - b.y) >= postHeight).toBe(true);
      }),
    );
  });

  test.each([
    [1, [1]],
    [4, [4]],
    [5, [3, 2]],
    [12, [4, 4, 4]],
  ])('%i posts stand in rows of %j', (count, sizes) => {
    const { spots } = trail(count, 1360);
    expect(sizes.map((_, row) => spots.filter((s) => s.row === row).length)).toEqual(sizes);
  });

  test('each row climbs and runs back the other way', () => {
    const { spots } = trail(12, 1360);
    const row = (n: number) => spots.filter((s) => s.row === n);
    expect(row(1)[0]!.y).toBeLessThan(row(0)[0]!.y);
    expect(row(2)[0]!.y).toBeLessThan(row(1)[0]!.y);
    expect(row(0)[0]!.x).toBeLessThan(row(0)[3]!.x);
    expect(row(1)[0]!.x).toBeGreaterThan(row(1)[3]!.x);
    expect(row(2)[0]!.x).toBeLessThan(row(2)[3]!.x);
  });
});

describe('walk', () => {
  test.each(layouts)('the trail past %i posts in %i px reaches them in order and paves every stretch', (count, width) => {
    const { at, stones } = walk(trail(count, width));
    expect(at).toHaveLength(count);
    expect([0, ...at, 1]).toEqual([0, ...at, 1].sort((a, b) => a - b));
    expect(new Set(stones.map((s) => s.leg))).toEqual(new Set([...at.keys(), null]));
  });
});

describe('nextUnmarked', () => {
  test.each<[string, PrevStatus[], number, number | null]>([
    ['the one after', [open, open, open], 0, 1],
    ['past marked ones', [open, done, carried, open], 0, 3],
    ['back round to the start', [open, done, open], 2, 0],
    ['none when the rest are marked, its own status not looked at', [done, open, carried], 1, null],
    ['none when it stands alone', [open], 0, null],
  ])('%s', (_, statuses, from, to) => {
    expect(nextUnmarked(posts(...statuses), id(from))).toBe(to === null ? null : id(to));
  });
});

describe('markChanges', () => {
  test('nothing changed is no change, though every view brings new objects', () => {
    expect(markChanges(posts(open, rescoped('a')), posts(open, rescoped('a')))).toEqual([]);
  });

  test.each<[string, PrevStatus, PrevStatus, { fell: boolean; raised: boolean; swapped: boolean }]>([
    ['done falls', open, done, { fell: true, raised: false, swapped: false }],
    ['still relevant raises a flag', open, carried, { fell: false, raised: true, swapped: false }],
    ['a re-scope raises a flag and swaps the plank', done, rescoped('a'), { fell: false, raised: true, swapped: true }],
    ['a flag already up is not raised again', carried, rescoped('a'), { fell: false, raised: false, swapped: true }],
    ['new wording swaps the plank again', rescoped('a'), rescoped('b'), { fell: false, raised: false, swapped: true }],
    ['a flag taken back falls', carried, done, { fell: true, raised: false, swapped: false }],
  ])('%s', (_, before, after, change) => {
    expect(markChanges(posts(open, before), posts(open, after))).toEqual([{ id: id(1), ...change }]);
  });

  test('a list that was replaced marks nothing', () => {
    expect(markChanges([], posts(done, carried))).toEqual([]);
  });
});
