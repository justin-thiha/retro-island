import { describe, expect, it } from 'vitest';
import { consoleAgenda } from './consoleAgenda';
import { PLAN_PRESETS } from './plan';
import { project } from './project';
import { F, as, goTo, play, room, testCtx } from './testkit';
import type { RetroState } from './types';

const MIN = 60_000;
const agendaAt = (s: RetroState, now: number) => consoleAgenda(project(s, F), now);
const starts = (s: RetroState, now: number) => agendaAt(s, now).rows.map((r) => r.plannedStart);

/** Leaves context at `t0`, which stamps startedAt. */
function trail(t0: number) {
  const ctx = testCtx();
  const s = room(ctx);
  ctx.now = t0;
  return { ctx, s: goTo(s, ctx, 'review') };
}

describe('consoleAgenda', () => {
  it('in context, plans review for when the context timer runs out and reads on time', () => {
    const ctx = testCtx();
    const s = room(ctx);
    const a = agendaAt(s, 10 * MIN);
    expect(a.startedAt).toBeNull();
    expect(a.overByMs).toBe(0);
    expect(a.rows.map((r) => r.state)).toEqual(['now', 'next', 'next', 'next', 'next', 'next']);
    // An idle context timer: context starts now and lasts its planned 5 minutes.
    expect(starts(s, 10 * MIN)).toEqual([10, 15, 20, 30, 40, 60].map((m) => m * MIN));
  });

  it('a running context timer moves the plan with what is left on it', () => {
    const ctx = testCtx();
    ctx.now = 0;
    const s = play(room(ctx), ctx, [as(F), { type: 'timer/resume' }]);
    // Two minutes into a five minute context: review is planned three minutes from now.
    expect(starts(s, 2 * MIN)[1]).toBe(5 * MIN);
    expect(agendaAt(s, 2 * MIN).overByMs).toBe(0);
  });

  it('anchors review on startedAt and adds each phase from the plan', () => {
    const t0 = 100 * MIN;
    const { s } = trail(t0);
    expect(starts(s, t0)).toEqual([-5, 0, 5, 15, 25, 45].map((m) => t0 + m * MIN));
    expect(agendaAt(s, t0).rows.map((r) => r.minutes)).toEqual([5, 5, 10, 10, 20, 10]);
    expect(agendaAt(s, t0).rows.map((r) => r.state)).toEqual(['past', 'now', 'next', 'next', 'next', 'next']);
  });

  it('is on time inside the phase slot and over once past its planned end', () => {
    const t0 = 100 * MIN;
    const { s } = trail(t0);
    expect(agendaAt(s, t0 + 4 * MIN).overByMs).toBe(0);
    expect(agendaAt(s, t0 + 7 * MIN).overByMs).toBe(2 * MIN);
  });

  it('is under when a phase starts before its planned start', () => {
    const t0 = 100 * MIN;
    const { ctx, s } = trail(t0);
    ctx.now = t0 + 3 * MIN;
    const gather = goTo(s, ctx, 'gather');
    expect(agendaAt(gather, t0 + 3 * MIN).overByMs).toBe(-2 * MIN);
    expect(agendaAt(gather, t0 + 3 * MIN).rows.map((r) => r.state)).toEqual(['past', 'past', 'now', 'next', 'next', 'next']);
  });

  it('follows the plan the facilitator set', () => {
    const ctx = testCtx();
    const s = play(room(ctx), ctx, [as(F), { type: 'agenda/set', minutes: PLAN_PRESETS[90] }]);
    ctx.now = 0;
    const review = goTo(s, ctx, 'review');
    expect(starts(review, 0)).toEqual([-7, 0, 8, 23, 38, 68].map((m) => m * MIN));
  });

  it('once finished, every row is past and the finish is measured against the end of the plan', () => {
    const t0 = 100 * MIN;
    const { ctx, s } = trail(t0);
    ctx.now = t0 + 58 * MIN;
    const done = goTo(s, ctx, 'done');
    const a = agendaAt(done, t0 + 90 * MIN);
    expect(a.rows.every((r) => r.state === 'past')).toBe(true);
    // The plan ends 55 minutes after review starts; the finish came 3 minutes later.
    expect(a.overByMs).toBe(3 * MIN);
  });
});
