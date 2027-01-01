// Rules added after the facilitator QA pass (T50).
import { describe, expect, test } from 'vitest';
import { actionsClip } from './miro';
import { formatNotes } from './notes';
import { project } from './project';
import { A, B, F, as, attempt, clustered, goTo, outcome, play, room, testCtx } from './testkit';
import type { CardId } from './types';

describe('a topic keeps running while the retro is out of the vote', () => {
  const discussing = () => {
    const ctx = testCtx();
    const { s: c, t1, t2 } = clustered(ctx);
    const s = play(
      goTo(c, ctx, 'vote'),
      ctx,
      [as(A), { type: 'vote/cast', theme: t1 }],
      [as(B), { type: 'vote/cast', theme: t2 }],
      [as(F), { type: 'voting/close' }],
      [as(F), { type: 'topic/start', theme: t1 }],
    );
    return { ctx, s, t1 };
  };

  const step = (type: 'phase/back' | 'phase/advance') => [as(F), { type }] as const;

  test.each([['back and return', 'phase/back', 'phase/advance'], ['on and back', 'phase/advance', 'phase/back']] as const)('%s keeps its clock and its note and marks nothing discussed', (_, away, home) => {
    const { ctx, s: v, t1 } = discussing();
    const noted = play(v, ctx, [as(F), { type: 'topic/note', theme: t1, text: 'halfway' }]);
    const out = play(noted, ctx, step(away));
    ctx.now += 60_000;
    const s = play(out, ctx, step(home));
    expect(s.phase).toBe('vote');
    expect(s.topic).toEqual(noted.topic);
    expect(s.discussed).toEqual([]);
    expect(s.topicNotes).toEqual({ [t1]: 'halfway' });
  });

  test('no view shows it outside the vote, and past the vote it counts as discussed', () => {
    const { ctx, s: v, t1 } = discussing();
    const back = project(play(v, ctx, step('phase/back')), A);
    expect([back.topic, back.discussed]).toEqual([null, []]);
    const on = project(play(v, ctx, step('phase/advance')), A);
    expect([on.topic, on.discussed]).toEqual([null, [t1]]);
  });

  test('one that was discussed before is listed once', () => {
    const { ctx, s: v, t1 } = discussing();
    const s = play(v, ctx, [as(F), { type: 'topic/end' }], [as(F), { type: 'topic/start', theme: t1 }], step('phase/advance'));
    expect(project(s, A).discussed).toEqual([t1]);
  });

  test('finishing ends it and counts it as discussed', () => {
    const { ctx, s: v, t1 } = discussing();
    const s = goTo(v, ctx, 'done');
    expect(s.topic).toBeNull();
    expect(s.discussed).toEqual([t1]);
    expect(project(s, A).discussed).toEqual([t1]);
  });
});

describe('a lone card can start its own theme', () => {
  test('theme/create with one card makes a one-card theme', () => {
    const ctx = testCtx();
    const { s: c } = clustered(ctx);
    const s = play(c, ctx, [as(A), { type: 'card/assign', card: c.revealed[0]!.id, theme: null }]);
    const lone = s.revealed[0]!.id;
    const r = play(s, ctx, [as(B), { type: 'theme/create', name: 'Solo', cards: [lone] }]);
    const solo = r.themes.find((t) => t.name === 'Solo');
    expect(r.revealed.find((x) => x.id === lone)?.theme).toBe(solo?.id);
  });

  test('the same card twice, or an unknown card, is refused', () => {
    const ctx = testCtx();
    const { s } = clustered(ctx);
    const id = s.revealed[0]!.id;
    expect(outcome(attempt(s, ctx, as(A), { type: 'theme/create', name: 'x', cards: [id, id] }))).toBe('no-such-card');
    expect(outcome(attempt(s, ctx, as(A), { type: 'theme/create', name: 'x', cards: ['gone' as CardId] }))).toBe('no-such-card');
  });
});

test('a carried action keeps an owner who never joins: it plants as it is, and the retro can finish', () => {
  const ctx = testCtx();
  let s = play(goTo(room(ctx), ctx, 'review'), ctx, [as(F), { type: 'previous/set', items: [{ text: 'write the runbook', ownerHint: 'Outsider', due: '' }] }]);
  s = goTo(play(s, ctx, [as(A), { type: 'previous/mark', id: s.previous[0]!.id, status: { kind: 'carried' } }]), ctx, 'actions');
  s = play(s, ctx, [as(A), { type: 'action/plant', id: s.actions[0]!.id }]);
  const view = project(s, F);
  expect(actionsClip(view)[0]!.text).toContain('write the runbook\tOutsider\tnext retro');
  expect(formatNotes(view, '', '2026-10-16')).toContain('| write the runbook | Outsider | next retro |');
  expect(outcome(attempt(s, ctx, as(F), { type: 'retro/finish', header: '' }))).toBe('ok');
});
