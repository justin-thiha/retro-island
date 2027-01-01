import { describe, expect, test } from 'vitest';
import { NUDGE, nudgeAtFour, nudgeOf } from './nudge';
import { project } from './project';
import { runSheet } from './runsheet';
import { A, F, as, attempt, goTo, outcome, play, room, testCtx } from './testkit';
import type { OutcomeKind, RetroState } from './types';

const add = (kind: OutcomeKind, plant = true, text: string = kind) => [as(A), { type: 'action/draft', kind, outcome: text, plant }] as const;
const dismiss = [as(F), { type: 'nudge/dismiss' }] as const;
/** What a player's board and the facilitator's run sheet say. */
const shown = (s: RetroState) => [nudgeOf(project(s, A)), runSheet(project(s, F), 0).nudge];

function agreed(...outcomes: ReturnType<typeof add>[]) {
  const ctx = testCtx();
  return { ctx, s: play(goTo(room(ctx), ctx, 'actions'), ctx, ...outcomes) };
}

describe('the nudge at four', () => {
  test('shows on the board and the run sheet from the fourth action or experiment, and insights never count', () => {
    const { ctx, s } = agreed(add('action'), add('experiment'), add('insight'), add('insight'), add('action'));
    expect(shown(s)).toEqual([null, null]);
    expect(shown(play(s, ctx, add('experiment')))).toEqual([NUDGE, NUDGE]);
  });

  test('a draft counts once it has text, as Finish would plant it', () => {
    const { ctx, s } = agreed(add('action'), add('action'), add('action'), add('action', false, ''));
    expect(nudgeAtFour(s.actions)).toBe(false);
    const written = play(s, ctx, [as(A), { type: 'action/edit', id: s.actions[3]!.id, patch: { outcome: 'now it has' } }]);
    expect(nudgeAtFour(written.actions)).toBe(true);
  });

  test('never refuses: the fourth and every one after plant as the first did', () => {
    const { s } = agreed(...Array.from({ length: 9 }, () => add('action')));
    expect(s.actions.filter((a) => a.stage === 'planted')).toHaveLength(9);
  });

  test('only the facilitator dismisses it, for everyone, and it stays away through a fifth action and a reopen', () => {
    const { ctx, s } = agreed(...Array.from({ length: 4 }, () => add('action')));
    expect(outcome(attempt(s, ctx, as(A), dismiss[1]))).toBe('not-facilitator');
    expect(shown(play(s, ctx, dismiss, add('action')))).toEqual([null, null]);
    const reopened = play(s, ctx, dismiss, [as(F), { type: 'retro/finish', header: '' }], [as(F), { type: 'phase/back' }]);
    expect(shown(reopened)).toEqual([null, null]);
  });

  test('is away while finished, and back after a reopen if nobody dismissed it', () => {
    const { ctx, s } = agreed(...Array.from({ length: 4 }, () => add('action')));
    const done = play(s, ctx, [as(F), { type: 'retro/finish', header: '' }]);
    expect(shown(done)).toEqual([null, null]);
    expect(shown(play(done, ctx, [as(F), { type: 'phase/back' }]))).toEqual([NUDGE, NUDGE]);
  });
});
