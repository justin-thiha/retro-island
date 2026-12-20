import { describe, expect, test } from 'vitest';
import { project } from './project';
import { RULES, finishBlockers } from './rules';
import { A, B, EVERYONE, F, PLAYER_TYPES, ROOM, SAMPLE, as, attempt, goTo, outcome, play, room, testCtx, type TestCtx } from './testkit';
import { OPEN_PHASES, PHASES, type ActionId, type PlayerId, type RetroState } from './types';

const finish = (header = 'Notes for the team page') => ({ type: 'retro/finish', header }) as const;

/** Actions phase with one draft that has an outcome, Ana as owner and a date, but is not planted yet. */
function withDraft(ctx: TestCtx): { s: RetroState; id: ActionId } {
  let s = play(goTo(room(ctx), ctx, 'actions'), ctx, [as(A), { type: 'action/draft', outcome: 'Halve the deploy time' }]);
  const id = s.actions[0]!.id;
  s = play(s, ctx, [as(A), { type: 'action/edit', id, patch: { owner: A, due: '2026-10-20' } }]);
  return { s, id };
}

describe('retro/finish', () => {
  test('is rejected from anyone but the facilitator', () => {
    const ctx = testCtx();
    const s = goTo(room(ctx), ctx, 'actions');
    expect(outcome(attempt(s, ctx, as(A), finish()))).toBe('not-facilitator');
  });

  test('is rejected while a draft action stands, naming it and what it lacks', () => {
    const ctx = testCtx();
    const { s, id } = withDraft(ctx);
    const r = attempt(s, ctx, as(F), finish());
    expect(r.ok ? null : r.error).toEqual({ code: 'not-finishable', blockers: [{ action: id, missing: [] }] });
    expect(finishBlockers(project(s, B))).toEqual([{ action: id, missing: [] }]);
  });

  test('is rejected outside actions', () => {
    const ctx = testCtx();
    for (const phase of OPEN_PHASES.filter((p) => p !== 'actions')) {
      const r = attempt(goTo(room(ctx), ctx, phase), ctx, as(F), finish());
      expect(r.ok ? null : r.error, phase).toEqual({ code: 'wrong-phase', opensIn: ['actions'] });
    }
  });

  test('is accepted once every action is planted, and records the time and the trimmed header', () => {
    const ctx = testCtx();
    const { s: drafted, id } = withDraft(ctx);
    const planted = play(drafted, ctx, [as(A), { type: 'action/plant', id }]);
    ctx.now = 5_000;
    const r = attempt(planted, ctx, as(F), finish('  Team page  '));
    if (!r.ok) throw new Error(r.error.code);
    expect(r.value.phase).toBe('done');
    expect(r.value.timer.kind).toBe('idle');
    expect(r.value.finish).toEqual({ at: 5_000, header: 'Team page' });
    expect(project(r.value, B).finish).toEqual({ at: 5_000, header: 'Team page' });
  });

  test('the projected finish holds no player id, for any viewer', () => {
    const ctx = testCtx();
    const s = goTo(room(ctx), ctx, 'done');
    for (const viewer of EVERYONE) {
      const finished = JSON.stringify(project(s, viewer).finish);
      for (const id of EVERYONE) expect(finished.includes(id), `${viewer} sees ${id}`).toBe(false);
    }
  });

  test('is accepted with no actions, and after a draft is removed', () => {
    const ctx = testCtx();
    expect(outcome(attempt(goTo(room(ctx), ctx, 'actions'), ctx, as(F), finish('')))).toBe('ok');
    const { s, id } = withDraft(ctx);
    const removed = play(s, ctx, [as(B), { type: 'action/remove', id }]);
    expect(outcome(attempt(removed, ctx, as(F), finish()))).toBe('ok');
  });

  test('rejects a header that is too long', () => {
    const ctx = testCtx();
    expect(outcome(attempt(goTo(room(ctx), ctx, 'actions'), ctx, as(F), finish('x'.repeat(281))))).toBe('invalid-text');
  });
});

describe('done is read-only', () => {
  test('every player event but room/close is rejected wrong-phase, from the facilitator, and nothing changes', () => {
    const ctx = testCtx();
    const s = goTo(room(ctx), ctx, 'done');
    for (const type of PLAYER_TYPES) {
      const r = attempt(s, ctx, as(F), SAMPLE[type]);
      if (type === 'room/close') expect(outcome(r), type).toBe('ok');
      else expect(r.ok ? null : r.error.code, type).toBe('wrong-phase');
    }
    expect(PLAYER_TYPES.filter((t) => RULES[t].phases.includes('done'))).toEqual(['room/close']);
  });

  test('phase/back from done is rejected, and phase/advance from actions never reaches done', () => {
    const ctx = testCtx();
    const done = goTo(room(ctx), ctx, 'done');
    expect(outcome(attempt(done, ctx, as(F), { type: 'phase/back' }))).toBe('wrong-phase');
    const actions = goTo(room(ctx), ctx, 'actions');
    expect(outcome(attempt(actions, ctx, as(F), { type: 'phase/advance' }))).toBe('no-next-phase');
    expect(PHASES.at(-1)).toBe('done');
  });

  test('room events still apply in done, so people can rejoin and see the printout', () => {
    const ctx = testCtx();
    const s = play(
      goTo(room(ctx), ctx, 'done'),
      ctx,
      [ROOM, { type: 'player/presence', player: A, present: false }],
      [ROOM, { type: 'player/join', player: A, name: 'Ana', initials: 'AN', colour: 'gold' }],
      [ROOM, { type: 'player/join', player: 'player-dee' as PlayerId, name: 'Dee', initials: 'DE', colour: '#F4A6A6' }],
      [ROOM, { type: 'facilitator/claim', player: B }],
    );
    expect(s.phase).toBe('done');
    expect(s.facilitator).toBe(B);
    expect(s.players.map((p) => p.name)).toContain('Dee');
  });
});
