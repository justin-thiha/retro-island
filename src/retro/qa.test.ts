// Rules added after the facilitator QA pass (T50).
import { describe, expect, test } from 'vitest';
import { formatExport } from './export';
import { formatNotes } from './notes';
import { project } from './project';
import { A, B, F, as, attempt, clustered, goTo, outcome, play, room, testCtx } from './testkit';
import { SUGGESTED_OWNER, type CardId } from './types';

describe('a topic ends with its phase', () => {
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

  test('advancing to actions ends the running topic and counts it as discussed', () => {
    const { ctx, s: v, t1 } = discussing();
    const s = play(v, ctx, [as(F), { type: 'phase/advance' }]);
    expect(s.phase).toBe('actions');
    expect(s.topic).toBeNull();
    expect(s.discussed).toEqual([t1]);
  });

  test('stepping back to cluster ends it too, without listing it twice', () => {
    const { ctx, s: v, t1 } = discussing();
    const s = play(v, ctx, [as(F), { type: 'topic/end' }], [as(F), { type: 'topic/start', theme: t1 }], [as(F), { type: 'phase/back' }]);
    expect(s.topic).toBeNull();
    expect(s.discussed).toEqual([t1]);
  });

  test('finishing clears a topic left over from a room saved before this rule', () => {
    const { ctx, s: v } = discussing();
    const actions = { ...v, phase: 'actions' as const };
    const r = attempt(actions, ctx, as(F), { type: 'retro/finish', header: '' });
    expect(outcome(r)).toBe('ok');
    if (r.ok) expect(r.value.topic).toBeNull();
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

describe('a carried action may keep the owner it suggested', () => {
  /** One signpost naming an owner who never joins, carried to a draft flag, now in actions. */
  const carried = (ownerHint = 'Outsider') => {
    const ctx = testCtx();
    let s = play(goTo(room(ctx), ctx, 'review'), ctx, [
      as(F),
      { type: 'previous/set', items: [{ text: 'write the runbook', ownerHint, due: '' }] },
    ]);
    s = play(s, ctx, [as(A), { type: 'previous/mark', id: s.previous[0]!.id, status: { kind: 'carried' } }]);
    s = goTo(s, ctx, 'actions');
    return { ctx, s, id: s.actions[0]!.id };
  };

  test('the suggested owner plants without being in the room, and the retro can finish', () => {
    const { ctx, s: d, id } = carried();
    const s = play(
      d,
      ctx,
      [as(A), { type: 'action/edit', id, patch: { owner: SUGGESTED_OWNER, due: '2026-10-30' } }],
      [as(A), { type: 'action/plant', id }],
    );
    expect(s.actions[0]).toMatchObject({ stage: 'planted', owner: SUGGESTED_OWNER, ownerHint: 'Outsider' });
    const view = project(s, F);
    expect(formatExport(view, '')).toContain('write the runbook | Outsider | 2026-10-30');
    expect(formatNotes(view, '', '2026-10-16')).toContain('| write the runbook | Outsider |');
    expect(outcome(attempt(s, ctx, as(F), { type: 'retro/finish', header: '' }))).toBe('ok');
  });

  test('a flag with no suggested owner cannot take one', () => {
    const { ctx, s } = carried('');
    const id = s.actions[0]!.id;
    expect(outcome(attempt(s, ctx, as(A), { type: 'action/edit', id, patch: { owner: SUGGESTED_OWNER } }))).toBe('no-such-player');
    const fresh = play(s, ctx, [as(A), { type: 'action/draft', outcome: 'new one' }]);
    const other = fresh.actions[1]!.id;
    expect(outcome(attempt(fresh, ctx, as(A), { type: 'action/edit', id: other, patch: { owner: SUGGESTED_OWNER } }))).toBe('no-such-player');
  });

  test('a present player still has to be in the room', () => {
    const { ctx, s: d, id } = carried();
    const s = play(d, ctx, [as(A), { type: 'action/edit', id, patch: { owner: B, due: '2026-10-30' } }]);
    const away = play(s, ctx, [{ kind: 'room' }, { type: 'player/presence', player: B, present: false }]);
    expect(outcome(attempt(away, ctx, as(A), { type: 'action/plant', id }))).toBe('owner-not-present');
  });
});
