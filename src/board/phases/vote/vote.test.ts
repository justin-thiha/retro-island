import { describe, expect, test } from 'vitest';
import { project } from '../../../retro/project';
import { A, B, C, F, as, clustered, goTo, play, testCtx } from '../../../retro/testkit';
import type { PlayerId, ThemeId } from '../../../retro/types';
import { castBlock, MAX_STACK, mineOn, nextWall, picksLeft, plinthColumns, ranking, stackHeight } from './vote';

function tiedVote() {
  const ctx = testCtx();
  const v = goTo(clustered(ctx).s, ctx, 'vote');
  const x = ['x1', 'x2', 'x3', 'x4', 'x5', 'x6'] as ThemeId[];
  const cast = (who: PlayerId, i: number) => [as(who), { type: 'vote/cast', theme: x[i]! }] as const;
  const s = play(
    { ...v, themes: x.map((id) => ({ id, name: id.toUpperCase() })) },
    ctx,
    cast(A, 0), cast(A, 0), cast(A, 0),
    cast(B, 1), cast(B, 1), cast(B, 2),
    cast(C, 3), cast(C, 4), cast(C, 5),
  );
  return { ctx, s, x };
}

describe('ranking', () => {
  test('is absent while voting is open, and counts only your own pebbles', () => {
    const { s, x } = tiedVote();
    expect(ranking(project(s, A))).toBeNull();
    expect(mineOn(project(s, A), x[0]!)).toBe(3);
    expect(mineOn(project(s, B), x[0]!)).toBe(0);
  });

  test('suggests the sure and tied themes of a pick, still so once they run or are discussed', () => {
    const { ctx, s: open, x } = tiedVote();
    const zero = { id: 'x7' as ThemeId, name: 'X7' };
    const s = play({ ...open, themes: [...open.themes, zero] }, ctx, [as(F), { type: 'voting/close' }]);
    const suggested = [true, true, true, true, true, true, false];
    const before = ranking(project(s, A))!;
    expect(before.map((r) => [r.name, r.tally, r.standing])).toEqual([
      ['X1', 3, 'agenda'],
      ['X2', 2, 'agenda'],
      ['X3', 1, 'tied'],
      ['X4', 1, 'tied'],
      ['X5', 1, 'tied'],
      ['X6', 1, 'tied'],
      ['X7', 0, 'off'],
    ]);
    expect(before.map((r) => r.suggested)).toEqual(suggested);
    expect(picksLeft(project(s, A))).toBe(1);

    const after = play(s, ctx, [as(F), { type: 'topic/start', theme: x[4]! }], [as(F), { type: 'topic/start', theme: zero.id }]);
    const rows = ranking(project(after, A))!;
    expect(rows.map((r) => r.standing)).toEqual(['agenda', 'agenda', 'tied', 'tied', 'discussed', 'tied', 'running']);
    expect(rows.map((r) => r.suggested)).toEqual(suggested);
    expect(picksLeft(project(after, A))).toBe(0);
  });

  test('has no picks left, not fewer than none, once more tied themes than slots have started', () => {
    const { ctx, s: open, x } = tiedVote();
    const s = play(open, ctx, [as(F), { type: 'voting/close' }], [as(F), { type: 'topic/start', theme: x[4]! }], [as(F), { type: 'topic/start', theme: x[3]! }]);
    expect(picksLeft(project(s, A))).toBe(0);
  });

  test('suggests the topics of a clear agenda and not the themes below it', () => {
    const ctx = testCtx();
    const { s: c, t1, t2 } = clustered(ctx);
    const closed = play(goTo(c, ctx, 'vote'), ctx, [as(A), { type: 'vote/cast', theme: t2 }], [as(F), { type: 'voting/close' }]);
    const groups = (s: typeof closed) => ranking(project(s, A))!.map((r) => [r.theme, r.standing, r.suggested]);
    expect(groups(closed)).toEqual([[t2, 'agenda', true], [t1, 'off', false]]);
    const both = play(closed, ctx, [as(F), { type: 'topic/start', theme: t2 }], [as(F), { type: 'topic/start', theme: t1 }]);
    expect(groups(both)).toEqual([[t2, 'discussed', true], [t1, 'running', false]]);
  });
});

describe('castBlock', () => {
  test('says none left before the limit, the limit while pebbles remain, and nothing when a pebble can go down', () => {
    const { s, x } = tiedVote();
    const view = project(s, A);
    expect(castBlock(view, x[0]!)).toBe('None left');
    const some = { ...view, you: { ...view.you, pebblesLeft: 1 }, rules: { ...view.rules, pebbles: 4 } };
    expect(castBlock(some, x[0]!)).toBe('Limit reached');
    expect(castBlock(some, x[1]!)).toBeNull();
  });
});

describe('stackHeight', () => {
  test('draws every pebble up to the cap and no more after it', () => {
    expect([0, 3, MAX_STACK, MAX_STACK + 1, 160].map(stackHeight)).toEqual([0, 3, 24, 24, 24]);
  });
});

describe('plinthColumns', () => {
  test('is one list at 560 px and under', () => {
    expect([1, 5, 20].map((n) => plinthColumns(n, 560))).toEqual([1, 1, 1]);
    expect(plinthColumns(20, 0)).toBe(1);
  });

  test('stands every theme in one row while each gets 125 px', () => {
    expect(plinthColumns(3, 1400)).toBe(3);
    expect(plinthColumns(8, 1000)).toBe(8);
    expect(plinthColumns(4, 561)).toBe(4);
  });

  test('splits evenly over as few rows as fit', () => {
    expect(plinthColumns(8, 999)).toBe(4);
    expect(plinthColumns(12, 1400)).toBe(6);
    expect(plinthColumns(20, 1360)).toBe(10);
    expect(plinthColumns(20, 720)).toBe(5);
  });

  test('has a column for no themes', () => {
    expect(plinthColumns(0, 1400)).toBe(1);
  });
});

describe('nextWall', () => {
  test('stands while voting is open, watched or not', () => {
    for (const was of [null, 'standing', 'breaking', 'down'] as const) {
      expect(nextWall(was, 'open', true)).toBe('standing');
      expect(nextWall(was, 'open', false)).toBe('standing');
    }
  });

  test('breaks at a close that was watched, and keeps breaking until it is told to stop', () => {
    expect(nextWall('standing', 'closed', true)).toBe('breaking');
    expect(nextWall('breaking', 'closed', true)).toBe('breaking');
  });

  test('is simply down on a first render after the close, once broken, and whenever nobody is watching', () => {
    expect(nextWall(null, 'closed', true)).toBe('down');
    expect(nextWall('down', 'closed', true)).toBe('down');
    expect(nextWall('standing', 'closed', false)).toBe('down');
    expect(nextWall('breaking', 'closed', false)).toBe('down');
  });
});
