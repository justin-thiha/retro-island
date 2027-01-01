// Outcome kinds (D21): an action, an experiment or an insight, and what each may hold.

import { describe, expect, test } from 'vitest';
import { encode, parseClientMessage, type EventId } from '../net/protocol';
import { project } from './project';
import { runSheet } from './runsheet';
import { A, as, attempt, B, C, dueOn, EVERYONE, F, goTo, outcome, ownedBy, play, room, testCtx } from './testkit';
import type { ActionId, ActionPatch, EventOf, OutcomeKind, PlayerEvent, RetroState, Score } from './types';

const DEFAULTS = { owner: { kind: 'team' }, due: { kind: 'next-retro' }, dueHint: '' } as const;
const NOTHING = { owner: { kind: 'none' }, due: { kind: 'none' }, dueHint: '' } as const;

/** In actions, with one outcome of `kind`. */
function having(kind: OutcomeKind, plant: boolean, more: Omit<EventOf<'action/draft'>, 'type' | 'outcome'> = {}) {
  const ctx = testCtx();
  const s = play(goTo(room(ctx), ctx, 'actions'), ctx, [as(A), { type: 'action/draft', outcome: 'x', kind, plant, ...more }]);
  return { ctx, s, id: s.actions[0]!.id };
}
const edit = (id: ActionId, patch: ActionPatch) => [as(A), { type: 'action/edit', id, patch }] as const;
const vote = (action: ActionId, score: Score) => ({ type: 'confidence/vote', action, score }) as const;
const close = [as(F), { type: 'confidence/close' }] as const;

describe('drafting', () => {
  test.each(['action', 'experiment'] as const)('an %s starts with the team and next retro, and plants as not started', (kind) => {
    expect(having(kind, false).s.actions).toMatchObject([{ kind, stage: 'draft', ...DEFAULTS }]);
    expect(having(kind, true).s.actions).toMatchObject([{ kind, stage: 'planted', progress: 'not started', ...DEFAULTS }]);
  });

  test('with no kind it is an action', () => {
    const ctx = testCtx();
    const s = play(goTo(room(ctx), ctx, 'actions'), ctx, [as(A), { type: 'action/draft', outcome: 'x' }]);
    expect(s.actions[0]!.kind).toBe('action');
  });

  test('an insight has no owner, due or progress, as a draft or planted', () => {
    for (const plant of [false, true]) {
      const { s, id } = having('insight', plant, { owner: { kind: 'none' }, due: { kind: 'none' } });
      expect(s.actions).toStrictEqual([{ id, kind: 'insight', stage: plant ? 'planted' : 'draft', outcome: 'x', link: '', from: null, ...NOTHING }]);
    }
  });
});

describe('what an insight refuses', () => {
  const TODO_FIELDS: readonly [string, Pick<ActionPatch, 'owner' | 'due'>][] = [
    ['the team', { owner: { kind: 'team' } }],
    ['a player', { owner: ownedBy(B) }],
    ['someone outside', { owner: { kind: 'outside', name: 'Sam' } }],
    ['next retro', { due: { kind: 'next-retro' } }],
    ['a date', { due: dueOn('2026-10-20') }],
  ];
  test.each(TODO_FIELDS)('%s, when drafted, when edited and when an action becomes one', (_, fields) => {
    const insight = having('insight', true);
    const action = having('action', true);
    expect(outcome(attempt(insight.s, insight.ctx, as(A), { type: 'action/draft', kind: 'insight', outcome: 'y', ...fields }))).toBe('no-such-action');
    expect(outcome(attempt(insight.s, insight.ctx, ...edit(insight.id, fields)))).toBe('no-such-action');
    expect(outcome(attempt(action.s, action.ctx, ...edit(action.id, { kind: 'insight', ...fields })))).toBe('no-such-action');
  });

  test('progress, when edited, when an action becomes one, and when planted', () => {
    const planted = having('insight', true);
    const draft = having('insight', false);
    const action = having('action', true);
    expect(outcome(attempt(planted.s, planted.ctx, ...edit(planted.id, { progress: 'in progress' })))).toBe('no-such-action');
    expect(outcome(attempt(action.s, action.ctx, ...edit(action.id, { kind: 'insight', progress: 'in progress' })))).toBe('no-such-action');
    for (const { s, ctx, id } of [draft, planted]) expect(outcome(attempt(s, ctx, as(A), { type: 'action/plant', id, progress: 'in progress' }))).toBe('no-such-action');
  });

  test('a confidence vote', () => {
    const { ctx, s, id } = having('insight', true);
    expect(outcome(attempt(s, ctx, as(A), vote(id, 3)))).toBe('no-such-action');
  });

  test('nothing blank: a page from before T90 can reword, link and plant one', () => {
    const { ctx, s: drafted } = having('insight', false);
    // The counter ids of testCtx are too short for the wire.
    const id = 'action-aaaaa' as ActionId;
    const s = { ...drafted, actions: drafted.actions.map((a) => ({ ...a, id })) };
    /** Over the wire, as that page sends it. */
    const sent = (event: object): PlayerEvent => {
      const msg = parseClientMessage(JSON.stringify({ type: 'event', id: '00000000-0000-4000-8000-000000000001', event }));
      if (msg?.type !== 'event') throw new Error('malformed');
      return msg.event;
    };
    const out = play(
      s,
      ctx,
      [as(A), sent({ type: 'action/edit', id, patch: { outcome: 'y', link: 'https://example.com' } })],
      [as(A), sent({ type: 'action/edit', id, patch: { owner: null, due: '' } })],
      [as(A), sent({ type: 'action/plant', id, progress: 'not started' })],
      [as(A), sent({ type: 'action/edit', id, patch: { progress: 'not started' } })],
    );
    expect(out.actions).toStrictEqual([{ id, kind: 'insight', stage: 'planted', outcome: 'y', link: 'https://example.com', from: null, ...NOTHING }]);
  });
});

test('the kind crosses the wire in a draft and an edit', () => {
  const id = '00000000-0000-4000-8000-000000000001' as EventId;
  for (const event of [
    { type: 'action/draft', outcome: 'x', kind: 'insight', plant: true },
    { type: 'action/edit', id: 'action-aaaaa' as ActionId, patch: { kind: 'experiment' } },
  ] satisfies PlayerEvent[]) {
    expect(parseClientMessage(encode({ type: 'event', id, event }))).toEqual({ type: 'event', id, event });
  }
});

describe('changing the kind', () => {
  const full = () => {
    const { ctx, s, id } = having('action', true, { owner: ownedBy(B), due: dueOn('2026-10-20') });
    return { ctx, id, s: play(s, ctx, edit(id, { link: 'https://example.com', progress: 'in progress' })) };
  };

  test('between an action and an experiment keeps everything else', () => {
    const { ctx, s, id } = full();
    const experiment = play(s, ctx, edit(id, { kind: 'experiment' }));
    expect(experiment.actions).toEqual([{ ...s.actions[0], kind: 'experiment' }]);
    expect(play(experiment, ctx, edit(id, { kind: 'action' })).actions).toEqual(s.actions);
  });

  test('to an insight keeps the text and the link and clears the rest', () => {
    const { ctx, s, id } = full();
    const insight = play(s, ctx, edit(id, { kind: 'insight', outcome: 'y' }));
    expect(insight.actions).toStrictEqual([{ id, kind: 'insight', stage: 'planted', outcome: 'y', link: 'https://example.com', from: null, ...NOTHING }]);
  });

  test.each(['action', 'experiment'] as const)('from an insight to an %s starts from the defaults, unless the edit says otherwise', (kind) => {
    const { ctx, s, id } = having('insight', true);
    expect(play(s, ctx, edit(id, { kind })).actions).toMatchObject([{ kind, stage: 'planted', progress: 'not started', ...DEFAULTS }]);
    const said = { owner: ownedBy(B), due: dueOn('2026-10-20'), progress: 'in progress' } as const;
    expect(play(s, ctx, edit(id, { kind, ...said })).actions).toMatchObject([{ kind, ...said }]);
    const draft = having('insight', false);
    const [todo] = play(draft.s, draft.ctx, edit(draft.id, { kind })).actions;
    expect(todo).toMatchObject({ kind, stage: 'draft', ...DEFAULTS });
    expect(todo).not.toHaveProperty('progress');
  });
});

describe('votes when the kind changes', () => {
  const confidence = (s: RetroState) => EVERYONE.map((p) => project(s, p).confidence);
  /** Ana, Ben and Cyd vote on the first of two planted actions, and only Ana on the second. */
  const voted = () => {
    const { ctx, s: one, id } = having('action', true);
    const s = play(one, ctx, [as(A), { type: 'action/draft', outcome: 'other', plant: true }]);
    const other = s.actions[1]!.id;
    return { ctx, id, other, s: play(s, ctx, [as(A), vote(id, 2)], [as(B), vote(id, 5)], [as(C), vote(id, 4)], [as(A), vote(other, 3)]) };
  };

  test('an action that becomes an experiment keeps them, open and closed', () => {
    const { ctx, s, id } = voted();
    expect(confidence(play(s, ctx, edit(id, { kind: 'experiment' })))).toEqual(confidence(s));
    const closed = play(s, ctx, close);
    expect(project(closed, F).confidence).toMatchObject({ totals: { [id]: { sum: 11, n: 3 } } });
    expect(confidence(play(closed, ctx, edit(id, { kind: 'experiment' })))).toEqual(confidence(closed));
  });

  test('while open, an insight drops them, and turned back it starts from none', () => {
    const { ctx, s, id, other } = voted();
    const insight = play(s, ctx, edit(id, { kind: 'insight' }));
    const none = [F, A, B, C].map((p) => ({ kind: 'open', answered: 1, mine: p === A ? { [other]: 3 } : {} }));
    expect(confidence(insight)).toEqual(none);
    const back = play(insight, ctx, edit(id, { kind: 'action' }));
    expect(confidence(back)).toEqual(none);
    expect(project(play(back, ctx, [as(B), vote(id, 1)], close), B).confidence).toEqual({ kind: 'closed', totals: { [id]: null, [other]: null }, mine: { [id]: 1 } });
  });

  test('after the close, an insight has no total, and turned back it reads as too few answers', () => {
    const { ctx, s, id, other } = voted();
    const insight = play(s, ctx, close, edit(id, { kind: 'insight' }));
    const mine = (p: string) => (p === A ? { [other]: 3 } : {});
    expect(confidence(insight)).toEqual(EVERYONE.map((p) => ({ kind: 'closed', totals: { [other]: null }, mine: mine(p) })));
    const back = play(insight, ctx, edit(id, { kind: 'experiment' }));
    expect(confidence(back)).toEqual(EVERYONE.map((p) => ({ kind: 'closed', totals: { [id]: null, [other]: null }, mine: mine(p) })));
    expect(outcome(attempt(back, ctx, as(B), vote(id, 1)))).toBe('answers-closed');
  });
});

describe('a carried action', () => {
  test.each([
    ['insight', 'action'],
    ['experiment', 'experiment'],
  ] as const)('marked again after its draft became an %s, is an %s with last retro\u2019s owner and due', (became, kind) => {
    const ctx = testCtx();
    let s = play(room(ctx), ctx, [as(F), { type: 'previous/set', items: [{ text: 'Write the runbook', ownerHint: 'Sam', due: '2026-10-20' }] }]);
    s = goTo(s, ctx, 'review');
    const id = s.previous[0]!.id;
    s = play(s, ctx, [as(A), { type: 'previous/mark', id, status: { kind: 'carried' } }]);
    s = goTo(play(goTo(s, ctx, 'actions'), ctx, edit(s.actions[0]!.id, { kind: became })), ctx, 'review');
    const carried = play(s, ctx, [as(A), { type: 'previous/mark', id, status: { kind: 'carried' } }]);
    expect(carried.actions).toMatchObject([{ kind, stage: 'draft', from: id, outcome: 'Write the runbook', owner: { kind: 'outside', name: 'Sam' }, due: dueOn('2026-10-20') }]);
    const rescoped = play(s, ctx, [as(A), { type: 'previous/mark', id, status: { kind: 'rescoped', outcome: 'One page', ownerHint: 'Bo', due: null } }]);
    expect(rescoped.actions).toMatchObject([{ kind, outcome: 'One page', owner: { kind: 'outside', name: 'Bo' }, due: { kind: 'next-retro' } }]);
  });
});

test('Finish plants a draft of every kind', () => {
  const { ctx, s } = having('insight', false);
  const drafts = play(s, ctx, [as(A), { type: 'action/draft', outcome: 'y', kind: 'experiment' }], [as(A), { type: 'action/draft', outcome: 'z' }], [as(A), { type: 'action/draft', outcome: '', kind: 'insight' }]);
  const done = goTo(drafts, ctx, 'done').actions;
  expect(done).toMatchObject([
    { kind: 'insight', stage: 'planted' },
    { kind: 'experiment', stage: 'planted', progress: 'not started' },
    { kind: 'action', stage: 'planted', progress: 'not started' },
  ]);
});

test('the run sheet counts flags without insights, and an insight alone is not unfinished', () => {
  const sheet = (s: RetroState) => runSheet(project(s, F), 0);
  const checkOf = (s: RetroState, id: string) => sheet(s).checks.find((c) => c.id === id);
  const { ctx, s } = having('insight', true);
  expect(checkOf(s, 'planted')).toMatchObject({ label: 'Flags planted: 0', ok: true });
  expect(sheet(s).ready).toBe(true);
  const drafted = play(s, ctx, [as(A), { type: 'action/draft', outcome: 'y', kind: 'experiment', plant: true }], [as(A), { type: 'action/draft', outcome: 'z', kind: 'insight' }]);
  expect(checkOf(drafted, 'planted')).toMatchObject({ label: 'Flags planted: 1' });
  expect(checkOf(drafted, 'drafts')).toMatchObject({ label: 'Drafts still on the board: 1', done: 2, of: 3, ok: false });
  expect(sheet(drafted).ready).toBe(false);
});
