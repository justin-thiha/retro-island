// T63: the time plan and the vote rules in the retro state.

import { describe, expect, test } from 'vitest';
import { initialState } from './initial';
import { DEFAULT_MINUTES, DEFAULT_RULES, PLAN_PRESETS, PRESET_LENGTHS, presetOf, totalMinutes } from './plan';
import { project } from './project';
import { A, as, attempt, B, clustered, F, goTo, outcome, play, room, testCtx, ownedBy, dueOn } from './testkit';
import { OPEN_PHASES, type PhaseMinutes, type RetroState, type ThemeId, type VoteRules } from './types';

const MIN = 60_000;
const minutes = (over: Partial<PhaseMinutes> = {}): PhaseMinutes => ({ ...DEFAULT_MINUTES, ...over });
const withRules = (s: RetroState, ctx: ReturnType<typeof testCtx>, over: Partial<VoteRules>) =>
  play(s, ctx, [as(F), { type: 'rules/set', rules: { ...DEFAULT_RULES, ...over } }]);

describe('defaults are the values every retro ran on before setup', () => {
  test('the plan is the 60 minute preset and the rules are 3, 3, 3 and 6', () => {
    const s = initialState();
    expect(s.plan.minutes).toEqual({ context: 5, review: 5, gather: 10, cluster: 10, vote: 20, actions: 10 });
    expect(s.rules).toEqual({ pebbles: 3, maxOnOneTheme: 3, topics: 3, topicMinutes: 6 });
    expect(s.timer).toEqual({ kind: 'idle', durationMs: 5 * MIN });
  });

  test('every preset sums to its length and names itself', () => {
    for (const len of PRESET_LENGTHS) {
      expect(totalMinutes(PLAN_PRESETS[len])).toBe(len);
      expect(presetOf(PLAN_PRESETS[len])).toBe(len);
    }
    expect(presetOf(minutes({ context: 7 }))).toBeNull();
  });
});

describe('agenda/set', () => {
  test('each preset applies through agenda/set and the idle context timer follows it', () => {
    const ctx = testCtx();
    for (const len of PRESET_LENGTHS) {
      const s = play(room(ctx), ctx, [as(F), { type: 'agenda/set', minutes: PLAN_PRESETS[len] }]);
      expect(s.plan.minutes).toEqual(PLAN_PRESETS[len]);
      expect(s.timer).toEqual({ kind: 'idle', durationMs: PLAN_PRESETS[len].context * MIN });
    }
  });

  test('a running timer is the facilitator’s: the plan changes, the clock does not', () => {
    const ctx = testCtx();
    const running = play(room(ctx), ctx, [as(F), { type: 'timer/resume' }]);
    const s = play(running, ctx, [as(F), { type: 'agenda/set', minutes: PLAN_PRESETS[90] }]);
    expect(s.timer).toEqual(running.timer);
    expect(s.plan.minutes).toEqual(PLAN_PRESETS[90]);
  });

  test('phase/advance starts each timer from its agenda minutes, and phase/back finds it as it was left', () => {
    const ctx = testCtx();
    const plan = { context: 2, review: 3, gather: 4, cluster: 6, vote: 7, actions: 8 };
    let s = play(room(ctx), ctx, [as(F), { type: 'agenda/set', minutes: plan }]);
    for (const phase of OPEN_PHASES.slice(1)) {
      s = play(s, ctx, [as(F), { type: 'phase/advance' }]);
      expect(s.phase).toBe(phase);
      expect(s.timer).toEqual({ kind: 'running', durationMs: plan[phase] * MIN, endsAt: ctx.now + plan[phase] * MIN });
    }
    const last = s;
    for (const phase of [...OPEN_PHASES].reverse().slice(1)) {
      s = play(s, ctx, [as(F), { type: 'phase/back' }]);
      expect(s.timer).toEqual(last.timers[phase]?.timer);
      expect(s.timer.durationMs).toBe(plan[phase] * MIN);
    }
  });

  test('retunes the unstarted timer of a phase left behind, and leaves a started one alone', () => {
    const ctx = testCtx();
    const s = play(room(ctx), ctx, [as(F), { type: 'phase/advance' }], [as(F), { type: 'phase/advance' }], [as(F), { type: 'agenda/set', minutes: minutes({ context: 9, review: 9 }) }]);
    const review = play(s, ctx, [as(F), { type: 'phase/back' }]);
    expect(review.timer).toMatchObject({ kind: 'running', durationMs: DEFAULT_MINUTES.review * MIN });
    expect(play(review, ctx, [as(F), { type: 'phase/back' }]).timer).toEqual({ kind: 'idle', durationMs: 9 * MIN });
  });

  test('is facilitator only, and refuses a minute count out of range or not whole', () => {
    const ctx = testCtx();
    const s = room(ctx);
    expect(outcome(attempt(s, ctx, as(A), { type: 'agenda/set', minutes: DEFAULT_MINUTES }))).toBe('not-facilitator');
    for (const bad of [0, -1, 1.5, 61, Number.NaN]) {
      expect(outcome(attempt(s, ctx, as(F), { type: 'agenda/set', minutes: minutes({ vote: bad }) })), String(bad)).toBe('invalid-duration');
    }
  });

  test('is refused in done', () => {
    const ctx = testCtx();
    const s = goTo(room(ctx), ctx, 'done');
    expect(outcome(attempt(s, ctx, as(F), { type: 'agenda/set', minutes: DEFAULT_MINUTES }))).toBe('wrong-phase');
  });

  test('every player sees the plan', () => {
    const ctx = testCtx();
    const s = play(room(ctx), ctx, [as(F), { type: 'agenda/set', minutes: PLAN_PRESETS[45] }]);
    expect(project(s, A).plan.minutes).toEqual(PLAN_PRESETS[45]);
  });
});

describe('rules/set', () => {
  test('is accepted in context, review, gather and cluster, and every player sees the rules', () => {
    const ctx = testCtx();
    for (const phase of ['context', 'review', 'gather', 'cluster'] as const) {
      const s = withRules(goTo(room(ctx), ctx, phase), ctx, { pebbles: 5, maxOnOneTheme: 2 });
      expect(s.rules).toEqual({ ...DEFAULT_RULES, pebbles: 5, maxOnOneTheme: 2 });
      expect(project(s, B).rules).toEqual(s.rules);
      expect(project(s, B).you.pebblesLeft).toBe(5);
    }
  });

  test('is refused from the vote on, so nobody’s pebbles change under them', () => {
    const ctx = testCtx();
    for (const phase of ['vote', 'actions'] as const) {
      const s = goTo(room(ctx), ctx, phase);
      expect(outcome(attempt(s, ctx, as(F), { type: 'rules/set', rules: DEFAULT_RULES }))).toBe('wrong-phase');
    }
  });

  test('stays locked after stepping back from a vote that has pebbles down or has closed', () => {
    const ctx = testCtx();
    const { s: clustered_, t1 } = clustered(ctx);
    const voted = play(goTo(clustered_, ctx, 'vote'), ctx, [as(A), { type: 'vote/cast', theme: t1 }]);
    const back = goTo(voted, ctx, 'cluster');
    expect(outcome(attempt(back, ctx, as(F), { type: 'rules/set', rules: DEFAULT_RULES }))).toBe('rules-locked');
    const closed = goTo(play(goTo(clustered_, ctx, 'vote'), ctx, [as(F), { type: 'voting/close' }]), ctx, 'cluster');
    expect(outcome(attempt(closed, ctx, as(F), { type: 'rules/set', rules: DEFAULT_RULES }))).toBe('rules-locked');
  });

  test('every view says whether the room takes rules now, so setup never waits for a refusal', () => {
    const ctx = testCtx();
    const { s: clustered_, t1 } = clustered(ctx);
    expect(project(clustered_, F).rulesOpen).toBe(true);
    const atVote = goTo(clustered_, ctx, 'vote');
    expect(project(atVote, F).rulesOpen).toBe(false);
    // A cast pebble changes nobody's rulesOpen during the vote, so it never times the cast (D5).
    const voted = play(atVote, ctx, [as(A), { type: 'vote/cast', theme: t1 }]);
    expect(project(voted, F).rulesOpen).toBe(false);
    // Stepping back: the facilitator sees the lock from someone else's pebble, which their own view cannot show.
    const back = goTo(voted, ctx, 'cluster');
    expect(project(back, F).votes.mine).toEqual([]);
    expect(project(back, F).rulesOpen).toBe(false);
    expect(project(back, B).rulesOpen).toBe(false);
    expect(outcome(attempt(back, ctx, as(F), { type: 'rules/set', rules: DEFAULT_RULES }))).toBe('rules-locked');
    const closed = goTo(play(atVote, ctx, [as(F), { type: 'voting/close' }]), ctx, 'cluster');
    expect(project(closed, F).rulesOpen).toBe(false);
    const taken = play(voted, ctx, [as(A), { type: 'vote/take', theme: t1 }]);
    expect(project(goTo(taken, ctx, 'cluster'), F).rulesOpen).toBe(true);
  });

  test('refuses rules out of range, including more on one theme than pebbles each', () => {
    const ctx = testCtx();
    const s = room(ctx);
    const bad: Partial<VoteRules>[] = [{ pebbles: 0 }, { pebbles: 11 }, { pebbles: 2, maxOnOneTheme: 3 }, { topics: 0 }, { topicMinutes: 2.5 }, { topicMinutes: 31 }];
    for (const over of bad) {
      expect(outcome(attempt(s, ctx, as(F), { type: 'rules/set', rules: { ...DEFAULT_RULES, ...over } })), JSON.stringify(over)).toBe('invalid-rules');
    }
    expect(outcome(attempt(s, ctx, as(A), { type: 'rules/set', rules: DEFAULT_RULES }))).toBe('not-facilitator');
  });
});

describe('the pebble cap follows the rules', () => {
  function castAll(pebbles: number, maxOnOneTheme: number) {
    const ctx = testCtx();
    const c = clustered(ctx);
    const s = goTo(withRules(c.s, ctx, { pebbles, maxOnOneTheme }), ctx, 'vote');
    return { ctx, s, t1: c.t1, t2: c.t2 };
  }
  const cast = (theme: ThemeId) => ({ type: 'vote/cast', theme }) as const;

  test.each([2, 5])('with %i pebbles each, that many land and one more is pebbles-spent', (n) => {
    const { ctx, s: start, t1, t2 } = castAll(n, n);
    let s = start;
    for (let i = 0; i < n; i++) s = play(s, ctx, [as(A), cast(i % 2 ? t2 : t1)]);
    expect(s.votes[A]).toHaveLength(n);
    expect(project(s, A).you.pebblesLeft).toBe(0);
    expect(outcome(attempt(s, ctx, as(A), cast(t1)))).toBe('pebbles-spent');
    // Taking one back frees exactly one.
    s = play(s, ctx, [as(A), { type: 'vote/take', theme: t1 }]);
    expect(project(s, A).you.pebblesLeft).toBe(1);
  });

  test('the view counts a voter as spent only at the room’s pebble count', () => {
    const { ctx, s: start, t1, t2 } = castAll(2, 2);
    const s = play(start, ctx, [as(A), cast(t1)], [as(A), cast(t2)], [as(B), cast(t1)]);
    expect(project(s, F).votes.spent).toBe(1);
  });

  test('maxOnOneTheme refuses a pebble past the cap on one theme, and the rest can go elsewhere', () => {
    const { ctx, s: start, t1, t2 } = castAll(5, 2);
    let s = play(start, ctx, [as(A), cast(t1)], [as(A), cast(t1)]);
    expect(outcome(attempt(s, ctx, as(A), cast(t1)))).toBe('theme-capped');
    s = play(s, ctx, [as(A), cast(t2)], [as(A), cast(t2)]);
    expect(outcome(attempt(s, ctx, as(A), cast(t2)))).toBe('theme-capped');
    expect(project(s, A).you.pebblesLeft).toBe(1);
  });

  test('a merge after stepping back never leaves a list over the cap on one theme', () => {
    const { ctx, s: start, t1, t2 } = castAll(4, 2);
    const voted = play(start, ctx, [as(A), cast(t1)], [as(A), cast(t1)], [as(A), cast(t2)], [as(A), cast(t2)]);
    const merged = play(goTo(voted, ctx, 'cluster'), ctx, [as(B), { type: 'theme/merge', from: t2, into: t1 }]);
    expect(merged.votes[A]).toEqual([t1, t1]);
  });
});

describe('topics and topic minutes follow the rules', () => {
  test('a topic’s timebox is topicMinutes', () => {
    const ctx = testCtx();
    const c = clustered(ctx);
    let s = goTo(withRules(c.s, ctx, { topicMinutes: 9 }), ctx, 'vote');
    s = play(s, ctx, [as(A), { type: 'vote/cast', theme: c.t1 }], [as(F), { type: 'voting/close' }], [as(F), { type: 'topic/start', theme: c.t1 }]);
    expect(s.topic).toEqual({ theme: c.t1, endsAt: ctx.now + 9 * MIN, durationMs: 9 * MIN });
  });

  test('one topic on the agenda leaves the second theme off it, and it can still start', () => {
    const ctx = testCtx();
    const c = clustered(ctx);
    let s = goTo(withRules(c.s, ctx, { topics: 1 }), ctx, 'vote');
    s = play(s, ctx, [as(A), { type: 'vote/cast', theme: c.t1 }], [as(A), { type: 'vote/cast', theme: c.t1 }], [as(B), { type: 'vote/cast', theme: c.t2 }], [as(F), { type: 'voting/close' }]);
    const view = project(s, F);
    expect(view.votes.kind === 'closed' && view.votes.agenda).toEqual({ kind: 'clear', topics: [c.t1] });
    expect(outcome(attempt(s, ctx, as(F), { type: 'topic/start', theme: c.t2 }))).toBe('ok');
  });
});

describe('a carried due that is not a date', () => {
  test('is kept as dueHint on the draft flag, and a dated due is not', () => {
    const ctx = testCtx();
    let s = play(room(ctx), ctx, [
      as(F),
      {
        type: 'previous/set',
        items: [
          { text: 'Write the runbook', ownerHint: 'Sam', due: 'next sprint' },
          { text: 'Pair on deploys', ownerHint: '', due: '2026-10-20' },
        ],
      },
    ]);
    s = goTo(s, ctx, 'review');
    const [loose, dated] = s.previous;
    s = play(s, ctx, [as(A), { type: 'previous/mark', id: loose!.id, status: { kind: 'carried' } }], [as(A), { type: 'previous/mark', id: dated!.id, status: { kind: 'carried' } }]);
    expect(s.actions.map(({ outcome, due, dueHint }) => ({ outcome, due, dueHint }))).toEqual([
      { outcome: 'Write the runbook', due: { kind: 'next-retro' }, dueHint: 'next sprint' },
      { outcome: 'Pair on deploys', due: dueOn('2026-10-20'), dueHint: '' },
    ]);
  });

  test('survives planting once a date is picked', () => {
    const ctx = testCtx();
    let s = play(room(ctx), ctx, [as(F), { type: 'previous/set', items: [{ text: 'Write the runbook', ownerHint: '', due: 'next sprint' }] }]);
    s = goTo(s, ctx, 'review');
    s = play(s, ctx, [as(A), { type: 'previous/mark', id: s.previous[0]!.id, status: { kind: 'carried' } }]);
    s = goTo(s, ctx, 'actions');
    const id = s.actions[0]!.id;
    s = play(s, ctx, [as(A), { type: 'action/edit', id, patch: { owner: ownedBy(A), due: dueOn('2026-12-31') } }], [as(A), { type: 'action/plant', id }]);
    expect(s.actions[0]).toMatchObject({ stage: 'planted', due: dueOn('2026-12-31'), dueHint: 'next sprint' });
  });
});
