import { expect, test } from 'vitest';
import { project } from '../retro/project';
import { A, F, as, goTo, play, room, testCtx } from '../retro/testkit';
import { wrapUpLine } from './wrapUpLine';

test('names the action and your own last answer, and goes quiet once the read closes', () => {
  const ctx = testCtx();
  const drafted = play(goTo(room(ctx), ctx, 'actions'), ctx, [as(A), { type: 'action/draft', outcome: 'Halve the deploy time' }]);
  const action = drafted.actions[0]!.id;
  const s = play(drafted, ctx, [as(A), { type: 'action/plant', id: action }]);
  const flag = { at: 'flag', action } as const;
  const stone = { at: 'stone', score: 4 } as const;
  expect(wrapUpLine(project(s, A), flag)).toBe('Press 1 to 5: how sure are you of "Halve the deploy time"?');
  expect(wrapUpLine(project(s, A), stone)).toBe('Stand here to give the retro 4 of 5. Only you see these numbers.');
  const answered = play(s, ctx, [as(A), { type: 'confidence/vote', action, score: 2 }], [as(A), { type: 'rating/give', score: 4 }]);
  expect(wrapUpLine(project(answered, A), flag)).toBe('Press 1 to 5: how sure are you of "Halve the deploy time"? You said 2.');
  expect(wrapUpLine(project(answered, F), flag)).not.toContain('You said');
  expect(wrapUpLine(project(answered, A), stone)).toBe('You gave the retro 4 of 5. Only you see these numbers.');
  const closed = play(answered, ctx, [as(F), { type: 'confidence/close' }], [as(F), { type: 'rating/close' }]);
  expect([flag, stone].map((spot) => wrapUpLine(project(closed, A), spot))).toEqual([null, null]);
});
