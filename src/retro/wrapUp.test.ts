import { describe, expect, test } from 'vitest';
import { project } from './project';
import { A, B, C, EVERYONE, F, as, attempt, goTo, outcome, play, room, testCtx } from './testkit';
import type { ActionId, RetroState, Score } from './types';

/** In actions, with one planted action per outcome and one draft. */
function planted(...outcomes: string[]) {
  const ctx = testCtx();
  let s = goTo(room(ctx), ctx, 'actions');
  const idOf = (text: string): ActionId => s.actions.find((a) => a.outcome === text)!.id;
  for (const text of [...outcomes, 'a draft']) s = play(s, ctx, [as(A), { type: 'action/draft', outcome: text }]);
  const ids = outcomes.map(idOf);
  s = play(s, ctx, ...ids.map((id) => [as(A), { type: 'action/plant', id }] as const));
  return { ctx, s, ids, draft: idOf('a draft') };
}
const vote = (action: ActionId, score: Score) => ({ type: 'confidence/vote', action, score }) as const;
const rate = (score: Score) => ({ type: 'rating/give', score }) as const;
const close = [as(F), { type: 'confidence/close' }] as const;
const closeRating = [as(F), { type: 'rating/close' }] as const;

describe('confidence votes', () => {
  test('a second vote on an action replaces the first, and leaves other actions alone', () => {
    const { ctx, s, ids } = planted('one', 'two');
    const [one, two] = ids as [ActionId, ActionId];
    const voted = play(s, ctx, [as(A), vote(one, 2)], [as(A), vote(two, 1)], [as(A), vote(one, 5)], [as(B), vote(one, 4)], [as(C), vote(one, 3)]);
    expect(project(voted, A).confidence).toEqual({ kind: 'open', answered: 3, mine: { [one]: 5, [two]: 1 } });
    expect(project(play(voted, ctx, close), A).confidence).toEqual({
      kind: 'closed',
      totals: { [one]: { sum: 12, n: 3 }, [two]: null },
      mine: { [one]: 5, [two]: 1 },
    });
  });

  test('only a planted action takes a vote', () => {
    const { ctx, s, draft } = planted('one');
    expect(outcome(attempt(s, ctx, as(A), vote(draft, 3)))).toBe('no-such-action');
    expect(outcome(attempt(s, ctx, as(A), vote('nope' as ActionId, 3)))).toBe('no-such-action');
  });

  test('the close is one-way, and changes nothing the second time', () => {
    const { ctx, s, ids } = planted('one');
    const closed = play(s, ctx, [as(A), vote(ids[0]!, 3)], close);
    expect(outcome(attempt(closed, ctx, as(B), vote(ids[0]!, 3)))).toBe('answers-closed');
    expect(play(closed, ctx, close).confidence).toEqual(closed.confidence);
    expect(play(goTo(closed, ctx, 'vote'), ctx, [as(F), { type: 'phase/advance' }]).confidence.closed).toBe(true);
  });

  test('removing an action drops its votes, and editing one keeps them', () => {
    const { ctx, s, ids } = planted('one', 'two');
    const [one, two] = ids as [ActionId, ActionId];
    const voted = play(s, ctx, [as(A), vote(one, 2)], [as(A), vote(two, 4)], [as(A), { type: 'action/edit', id: two, patch: { outcome: 'two, reworded' } }]);
    const gone = play(voted, ctx, [as(B), { type: 'action/remove', id: one }]);
    expect(gone.confidence.votes).toEqual({ [two]: { [A]: 4 } });
  });

  test('an action planted after the close reads as too few answers', () => {
    const { ctx, s, draft } = planted('one');
    const late = play(s, ctx, close, [as(A), { type: 'action/plant', id: draft }]);
    expect(project(late, A).confidence).toMatchObject({ kind: 'closed', totals: { [draft]: null } });
  });
});

describe('the rating', () => {
  test('a second rating replaces the first', () => {
    const { ctx, s } = planted();
    const rated = play(s, ctx, [as(A), rate(1)], [as(A), rate(5)], [as(B), rate(4)], [as(C), rate(4)]);
    expect(project(rated, A).rating).toEqual({ kind: 'open', answered: 3, mine: 5 });
    expect(project(play(rated, ctx, closeRating), F).rating).toEqual({ kind: 'closed', total: { sum: 13, n: 3 }, mine: null });
  });

  test('two answers close as no total', () => {
    const { ctx, s } = planted();
    const closed = play(s, ctx, [as(A), rate(1)], [as(B), rate(4)], closeRating);
    expect(project(closed, C).rating).toEqual({ kind: 'closed', total: null, mine: null });
    expect(outcome(attempt(closed, ctx, as(C), rate(3)))).toBe('answers-closed');
  });
});

describe('who can see an answer', () => {
  /** Three people answer, with these scores between them. */
  const answered = (scores: readonly [Score, Score, Score], end: (s: RetroState, ctx: ReturnType<typeof testCtx>) => RetroState = (s) => s) => {
    const { ctx, s, ids } = planted('one');
    const steps = ([A, B, C] as const).flatMap((p, i) => [[as(p), vote(ids[0]!, scores[i]!)] as const, [as(p), rate(scores[i]!)] as const]);
    return end(play(s, ctx, ...steps), ctx);
  };

  test('while open, someone else swapping their score changes nothing a viewer is sent', () => {
    expect(project(answered([1, 5, 2]), F)).toEqual(project(answered([4, 3, 5]), F));
    expect(project(answered([1, 5, 2]), A)).toEqual(project(answered([1, 3, 5]), A));
  });

  test('once closed, who gave which score still does not show, only what they add up to', () => {
    const both = (s: RetroState, ctx: ReturnType<typeof testCtx>) => play(s, ctx, close, closeRating);
    expect(project(answered([1, 5, 2], both), F)).toEqual(project(answered([5, 2, 1], both), F));
  });

  test('neither section names a player, open or closed', () => {
    const both = (s: RetroState, ctx: ReturnType<typeof testCtx>) => play(s, ctx, close, closeRating);
    for (const s of [answered([1, 5, 2]), answered([1, 5, 2], both)])
      for (const viewer of EVERYONE) {
        const { confidence, rating } = project(s, viewer);
        for (const id of EVERYONE) expect(JSON.stringify([confidence, rating])).not.toContain(id);
      }
  });

  test('removing a player who answered leaves the count and the totals as they were', () => {
    const remove = (s: RetroState, ctx: ReturnType<typeof testCtx>) => play(s, ctx, [as(F), { type: 'player/remove', player: A }]);
    const before = answered([1, 5, 2]);
    const after = answered([1, 5, 2], remove);
    expect([project(after, F).confidence, project(after, F).rating]).toEqual([project(before, F).confidence, project(before, F).rating]);
  });
});

test('finishing closes both', () => {
  const { ctx, s, ids, draft } = planted('one');
  const done = play(s, ctx, ...([A, B, C] as const).map((p) => [as(p), vote(ids[0]!, 4)] as const), [as(F), { type: 'retro/finish', header: '' }]);
  const view = project(done, F);
  expect(view.confidence).toEqual({ kind: 'closed', totals: { [ids[0]!]: { sum: 12, n: 3 }, [draft]: null }, mine: {} });
  expect(view.rating).toEqual({ kind: 'closed', total: null, mine: null });
  expect(outcome(attempt(done, ctx, as(A), rate(3)))).toBe('wrong-phase');
});

test('a reopen leaves both closed, and nobody sees a total move', () => {
  const { ctx, s, ids } = planted('one', 'two');
  const [one, two] = ids as [ActionId, ActionId];
  // Fay answers neither, so there is a late answer to refuse as well as changed ones.
  const answers = ([A, B, C] as const).flatMap((p, i) => [[as(p), vote(one, (i + 2) as Score)] as const, [as(p), rate((i + 3) as Score)] as const]);
  const done = play(s, ctx, ...answers, [as(A), vote(two, 1)], [as(F), { type: 'retro/finish', header: '' }]);
  const reads = (state: RetroState) => EVERYONE.map((p) => [project(state, p).confidence, project(state, p).rating]);
  const reopened = play(done, ctx, [as(F), { type: 'phase/back' }]);
  expect(reads(reopened)).toEqual(reads(done));
  expect(project(reopened, F).confidence).toMatchObject({ kind: 'closed', totals: { [one]: { sum: 9, n: 3 }, [two]: null } });
  for (const p of EVERYONE) {
    expect(outcome(attempt(reopened, ctx, as(p), vote(one, 5)))).toBe('answers-closed');
    expect(outcome(attempt(reopened, ctx, as(p), rate(1)))).toBe('answers-closed');
  }
  const again = play(reopened, ctx, [as(A), { type: 'action/edit', id: two, patch: { outcome: 'two, reworded' } }], [as(F), { type: 'retro/finish', header: '' }]);
  expect(reads(again)).toEqual(reads(done));

  const late = play(reopened, ctx, [as(A), { type: 'action/draft', outcome: 'three', plant: true }]);
  expect(project(late, A).confidence).toMatchObject({ kind: 'closed', totals: { [late.actions.at(-1)!.id]: null } });
});
