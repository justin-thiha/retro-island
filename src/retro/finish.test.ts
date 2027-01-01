import { describe, expect, test } from 'vitest';
import { project } from './project';
import { RULES, leftoverDrafts } from './rules';
import { A, B, EVERYONE, F, PLAYER_TYPES, ROOM, SAMPLE, as, attempt, goTo, outcome, play, room, testCtx, type TestCtx, ownedBy, dueOn } from './testkit';
import { OPEN_PHASES, PHASES, type ActionId, type PlayerId, type RetroState } from './types';

const finish = (header = 'Notes for the team page') => ({ type: 'retro/finish', header }) as const;

/** Actions phase with one draft that has an outcome, Ana as owner and a date, but is not planted yet. */
function withDraft(ctx: TestCtx): { s: RetroState; id: ActionId } {
  let s = play(goTo(room(ctx), ctx, 'actions'), ctx, [as(A), { type: 'action/draft', outcome: 'Halve the deploy time' }]);
  const id = s.actions[0]!.id;
  s = play(s, ctx, [as(A), { type: 'action/edit', id, patch: { owner: ownedBy(A), due: dueOn('2026-10-20') } }]);
  return { s, id };
}

describe('retro/finish', () => {
  test('is rejected from anyone but the facilitator', () => {
    const ctx = testCtx();
    const s = goTo(room(ctx), ctx, 'actions');
    expect(outcome(attempt(s, ctx, as(A), finish()))).toBe('not-facilitator');
  });

  test('plants every draft with text and drops the empty ones, as leftoverDrafts counts them', () => {
    const ctx = testCtx();
    const { s: drafted, id } = withDraft(ctx);
    const s = play(
      drafted,
      ctx,
      [as(B), { type: 'action/draft', outcome: 'Book a demo slot', plant: true }],
      [as(B), { type: 'action/draft', outcome: ' ' }],
    );
    expect(leftoverDrafts(project(s, F).actions)).toEqual({ planted: 1, dropped: 1 });
    const { actions } = play(s, ctx, [as(F), finish()]);
    expect(actions).toMatchObject([
      { id, stage: 'planted', outcome: 'Halve the deploy time', owner: ownedBy(A), due: dueOn('2026-10-20'), progress: 'not started' },
      { stage: 'planted', outcome: 'Book a demo slot' },
    ]);
    expect(actions).toHaveLength(2);
    expect(leftoverDrafts(actions)).toEqual({ planted: 0, dropped: 0 });
  });

  test('is rejected outside actions', () => {
    const ctx = testCtx();
    for (const phase of OPEN_PHASES.filter((p) => p !== 'actions')) {
      const r = attempt(goTo(room(ctx), ctx, phase), ctx, as(F), finish());
      expect(r.ok ? null : r.error, phase).toEqual({ code: 'wrong-phase', opensIn: ['actions'] });
    }
  });

  test('records the time and the trimmed header', () => {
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

  test('is accepted with no actions', () => {
    const ctx = testCtx();
    expect(outcome(attempt(goTo(room(ctx), ctx, 'actions'), ctx, as(F), finish('')))).toBe('ok');
  });

  test('rejects a header that is too long', () => {
    const ctx = testCtx();
    expect(outcome(attempt(goTo(room(ctx), ctx, 'actions'), ctx, as(F), finish('x'.repeat(281))))).toBe('invalid-text');
  });
});

describe('done takes no edits', () => {
  test('every player event but room/close and phase/back is rejected wrong-phase, from the facilitator', () => {
    const ctx = testCtx();
    const s = goTo(room(ctx), ctx, 'done');
    for (const type of PLAYER_TYPES) {
      const r = attempt(s, ctx, as(F), SAMPLE[type]);
      if (type === 'room/close' || type === 'phase/back') expect(outcome(r), type).toBe('ok');
      else expect(r.ok ? null : r.error.code, type).toBe('wrong-phase');
    }
    expect(PLAYER_TYPES.filter((t) => RULES[t].phases.includes('done'))).toEqual(['phase/back', 'room/close']);
  });

  test('phase/advance from actions never reaches done', () => {
    const ctx = testCtx();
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

describe('reopening', () => {
  const back = [as(F), { type: 'phase/back' }] as const;

  test('goes back to actions with every action, the finish and the next facilitator, for the facilitator only', () => {
    const ctx = testCtx();
    const { s } = withDraft(ctx);
    const done = play(s, ctx, [as(F), { type: 'next/set', player: B }], [as(F), finish('Team page')]);
    expect(outcome(attempt(done, ctx, as(A), { type: 'phase/back' }))).toBe('not-facilitator');
    ctx.now = 9_000;
    const reopened = play(done, ctx, back);
    expect(reopened.phase).toBe('actions');
    expect(reopened.actions).toEqual(done.actions);
    expect(reopened.finish).toEqual({ at: 1_000, header: 'Team page' });
    expect(reopened.nextFacilitator).toBe(B);
  });

  test('takes edits, and the next finish carries them and replaces the time and header', () => {
    const ctx = testCtx();
    const { s, id } = withDraft(ctx);
    const edited = play(s, ctx, [as(F), finish('Team page')], back, [as(A), { type: 'action/edit', id, patch: { outcome: 'Halve the build time' } }]);
    ctx.now = 60_000;
    const again = play(edited, ctx, [as(F), finish('Team page, fixed')]);
    expect(again.finish).toEqual({ at: 60_000, header: 'Team page, fixed' });
    expect(again.actions).toMatchObject([{ id, stage: 'planted', outcome: 'Halve the build time' }]);
  });

  test("resumes the phase's timer where the finish left it", () => {
    const ctx = testCtx();
    const running = goTo(room(ctx), ctx, 'actions');
    if (running.timer.kind !== 'running') throw new Error('the actions timer is not running');
    const { durationMs, endsAt } = running.timer;
    ctx.now += 120_000;
    const done = play(running, ctx, [as(F), finish()]);
    expect(done.timer).toEqual({ kind: 'idle', durationMs: 0 });
    ctx.now += 600_000;
    const reopened = play(done, ctx, back);
    expect(reopened.timer).toEqual({ kind: 'running', durationMs, endsAt: endsAt + 600_000 });
    expect(Object.keys(reopened.timers)).not.toContain('done');

    const paused = play(running, ctx, [as(F), { type: 'timer/pause' }]);
    expect(play(paused, ctx, [as(F), finish()], back).timer).toEqual(paused.timer);
  });

  test('a room finished before its timer was kept gets the planned one, not started', () => {
    const ctx = testCtx();
    const done = goTo(room(ctx), ctx, 'done');
    const { actions: _parked, ...timers } = done.timers;
    expect(play({ ...done, timers }, ctx, back).timer).toEqual({ kind: 'idle', durationMs: done.plan.minutes.actions * 60_000 });
  });
});
