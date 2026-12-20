import { describe, expect, test } from 'vitest';
import { project } from '../../../retro/project';
import { A, B, C, F, as, clustered, goTo, play, testCtx } from '../../../retro/testkit';
import type { PlayerId, ThemeId } from '../../../retro/types';
import { mineOn, picksLeft, ranking } from './vote';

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

  test('marks sure themes on the agenda and tied ones for the facilitator, until the slot is used', () => {
    const { ctx, s: open, x } = tiedVote();
    const s = play(open, ctx, [as(F), { type: 'voting/close' }]);
    const before = ranking(project(s, A))!;
    expect(before.map((r) => [r.name, r.tally, r.standing, r.startable])).toEqual([
      ['X1', 3, 'agenda', true],
      ['X2', 2, 'agenda', true],
      ['X3', 1, 'tied', true],
      ['X4', 1, 'tied', true],
      ['X5', 1, 'tied', true],
      ['X6', 1, 'tied', true],
    ]);
    expect(picksLeft(project(s, A))).toBe(1);

    const after = play(s, ctx, [as(F), { type: 'topic/start', theme: x[4]! }]);
    expect(ranking(project(after, A))!.map((r) => [r.standing, r.startable])).toEqual([
      ['agenda', true],
      ['agenda', true],
      ['tied', false],
      ['tied', false],
      ['running', false],
      ['tied', false],
    ]);
    expect(picksLeft(project(after, A))).toBe(0);
    const ended = play(after, ctx, [as(F), { type: 'topic/end' }]);
    expect(ranking(project(ended, A))![4]).toMatchObject({ standing: 'discussed', startable: true });
  });
});
