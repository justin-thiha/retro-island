import { expect, test } from 'vitest';
import { project, type PlayerView } from '../retro/project';
import { A, as, F, goTo, play, room, testCtx } from '../retro/testkit';
import { openAt, spotById, type StationId } from '../world/stations/station';
import type { WrapUpSpot } from './clientStore';
import { pillOf } from './pill';

const at = (view: PlayerView, id: StationId | null, more: { target?: string; reading?: boolean; following?: boolean; spot?: WrapUpSpot | null } = {}) => {
  const station = id ? spotById(id) : null;
  return { view, following: false, target: null, reading: false, spot: null, station, open: station && openAt(station, view), here: 'Here', ...more } as Parameters<typeof pillOf>[0];
};

test('a stop says its phase, a shut one when it opens, the crystal its name, and open ground nothing', () => {
  const view = project(room(testCtx()), A);
  expect(pillOf(at(view, 'fire'), null)).toEqual({ line: 'station', acts: true, text: 'Here' });
  expect(pillOf(at(view, 'ridge'), null)).toEqual({ line: 'closed', acts: false, text: 'Opens in Vote and discuss' });
  expect(pillOf(at(view, 'crystal'), null)).toMatchObject({ line: 'crystal', acts: true });
  expect(pillOf(at(view, null), null)).toBeNull();
});

test('following comes first and the whirlpool last', () => {
  const view = project(room(testCtx()), A);
  expect(pillOf(at(view, 'fire', { following: true, reading: true }), 'open')).toMatchObject({ line: 'following', acts: false });
  expect(pillOf(at(view, 'fire', { reading: true }), 'open')).toMatchObject({ line: 'notes', acts: true });
  expect(pillOf(at(view, 'fire'), 'open')?.line).toBe('station');
  expect(pillOf(at(view, null), 'open')?.line).toBe('whirlpoolOpen');
  expect(pillOf(at(view, null), 'closed')?.line).toBe('whirlpoolShut');
});

test('a vote names the theme last and counts what is left, until nothing is', () => {
  const view = project(room(testCtx()), A);
  const voting = (pebblesLeft: number) => ({ ...view, themes: [{ id: 't1', name: 'Slow builds' }], you: { ...view.you, pebblesLeft } }) as unknown as PlayerView;
  expect(pillOf(at(voting(3), 'ridge', { target: 't1' }), null)).toEqual({ line: 'vote', acts: true, text: 'Drop a pebble (3 left) on Slow builds' });
  expect(pillOf(at(voting(0), 'ridge', { target: 't1' }), null)).toMatchObject({ line: 'voteEmpty', acts: false });
});

test('at a flag or a stone it asks, then says what you answered, then gives way to the stop once the read closes', () => {
  const ctx = testCtx();
  const drafted = play(goTo(room(ctx), ctx, 'actions'), ctx, [as(A), { type: 'action/draft', outcome: 'Halve the deploy time' }]);
  const action = drafted.actions[0]!.id;
  const s = play(drafted, ctx, [as(A), { type: 'action/plant', id: action }]);
  const flag = { at: 'flag', action } as const;
  const stone = { at: 'stone', score: 4 } as const;
  const says = (state: typeof s, spot: WrapUpSpot) => pillOf(at(project(state, A), 'summit', { spot }), null);
  expect(says(s, flag)).toMatchObject({ line: 'flag', acts: false });
  expect(says(s, stone)?.text).toContain('Stand here to give the retro 4 of 5');
  const answered = play(s, ctx, [as(A), { type: 'confidence/vote', action, score: 2 }], [as(A), { type: 'rating/give', score: 4 }]);
  expect(says(answered, flag)?.text).toBe('You said 2 of 5. Tap to change it.');
  expect(says(answered, stone)?.line).toBe('stoneGiven');
  const closed = play(answered, ctx, [as(F), { type: 'confidence/close' }], [as(F), { type: 'rating/close' }]);
  expect([says(closed, flag)?.line, says(closed, stone)?.line]).toEqual(['station', 'station']);
});
