import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HEALTH_BANK } from './health';
import { DEFAULT_RULES } from './plan';
import { project } from './project';
import { LIMITS, can } from './rules';
import { COPY, runSheet, type RunSheet } from './runsheet';
import { A, B, C, EVERYONE, F, ROOM, add, as, clustered, goTo, joined, play, room, tick, type TestCtx, testCtx } from './testkit';
import type { Phase, PlayerEventType, RetroEvent, RetroState } from './types';

const TOPIC_MS = DEFAULT_RULES.topicMinutes * 60_000;

const facilitator = (s: RetroState, now = 0) => runSheet(project(s, F), now);
const by = (who: typeof F, event: RetroEvent) => [as(who), event] as const;
const moods = (...who: (typeof F)[]) => who.map((p) => by(p, { type: 'mood/log', mood: 3 }));

/** Steps the pending snapshot the way the room's tick does. */
function step(s: RetroState, ctx: TestCtx): RetroState {
  ctx.now += LIMITS.pendingStepMs;
  return play(s, ctx, tick);
}

function signposts(ctx: TestCtx, decided: number): RetroState {
  let s = play(goTo(room(ctx), ctx, 'review'), ctx, by(F, {
    type: 'previous/set',
    items: [
      { text: 'Ship it', ownerHint: '', due: '' },
      { text: 'Fix it', ownerHint: '', due: '' },
    ],
  }));
  for (const p of s.previous.slice(0, decided)) {
    s = play(s, ctx, by(F, { type: 'previous/mark', id: p.id, status: { kind: 'done' } }));
  }
  return s;
}

/** Vote phase over clustered()'s two themes; Ana backs the first, Ben the second. */
function voted(ctx: TestCtx) {
  const { s, t1, t2 } = clustered(ctx);
  const open = play(goTo(s, ctx, 'vote'), ctx, by(A, { type: 'vote/cast', theme: t1 }), by(B, { type: 'vote/cast', theme: t2 }));
  return { open, closed: play(open, ctx, by(F, { type: 'voting/close' })), t1, t2 };
}

interface Row {
  readonly name: string;
  readonly build: (ctx: TestCtx) => RetroState;
  readonly phase: Phase;
  readonly ready: boolean;
  readonly primary: PlayerEventType | null;
  /** Check id to its label, in order. */
  readonly checks: Readonly<Record<string, string>>;
  readonly notReady?: string;
}

const ROWS: readonly Row[] = [
  {
    name: 'context, nobody has logged',
    build: (ctx) => room(ctx),
    phase: 'context',
    ready: false,
    primary: 'moods/close',
    checks: { purpose: 'Purpose is on the board', moods: '0 of 4 logged a mood' },
    notReady: 'Not everyone has logged a mood (4 to go). Moving on closes the mood check.',
  },
  {
    name: 'context, everyone has logged',
    build: (ctx) => play(room(ctx), ctx, by(F, { type: 'room/purpose', text: 'Why' }), ...moods(...EVERYONE)),
    phase: 'context',
    ready: true,
    primary: 'moods/close',
    checks: { purpose: 'Purpose is on the board', moods: '4 of 4 logged a mood' },
  },
  {
    name: 'context, mood check closed early',
    build: (ctx) => play(room(ctx), ctx, ...moods(A), by(F, { type: 'moods/close' })),
    phase: 'context',
    ready: true,
    primary: null,
    checks: { purpose: 'Purpose is on the board', moods: 'Mood check closed' },
  },
  {
    name: 'review, no signposts pasted',
    build: (ctx) => goTo(room(ctx), ctx, 'review'),
    phase: 'review',
    ready: true,
    primary: null,
    checks: { signposts: 'Nothing to review: no actions were pasted at setup.' },
  },
  {
    name: 'review, one of two decided',
    build: (ctx) => signposts(ctx, 1),
    phase: 'review',
    ready: false,
    primary: null,
    checks: { signposts: 'Signposts up: 2', decided: '1 of 2 decided' },
    notReady: 'Signposts still open: 1.',
  },
  {
    name: 'review, every signpost decided',
    build: (ctx) => signposts(ctx, 2),
    phase: 'review',
    ready: true,
    primary: null,
    checks: { signposts: 'Signposts up: 2', decided: '2 of 2 decided' },
  },
  {
    name: 'gather, cards face down after a step',
    build: (ctx) => step(play(goTo(room(ctx), ctx, 'gather'), ctx, add(A, 'a'), add(B, 'b'), add(F, 'f')), ctx),
    phase: 'gather',
    ready: false,
    primary: 'cards/reveal',
    checks: { written: 'Cards written: 3', revealed: 'Cards revealed' },
    notReady: 'Cards are still face down.',
  },
  {
    name: 'gather, others still counted from the last step',
    build: (ctx) => play(goTo(room(ctx), ctx, 'gather'), ctx, add(A, 'a'), add(F, 'f')),
    phase: 'gather',
    ready: false,
    primary: 'cards/reveal',
    checks: { written: 'Cards written: 1', revealed: 'Cards revealed' },
  },
  {
    name: 'gather, revealed',
    build: (ctx) => goTo(clustered(ctx).s, ctx, 'gather'),
    phase: 'gather',
    ready: true,
    primary: null,
    checks: { written: 'Face down: 0', revealed: 'Cards revealed' },
  },
  {
    name: 'gather, more written after a reveal',
    build: (ctx) => play(goTo(clustered(ctx).s, ctx, 'gather'), ctx, add(F, 'late')),
    phase: 'gather',
    ready: false,
    primary: 'cards/reveal',
    checks: { written: 'Face down: 1', revealed: 'Cards revealed' },
  },
  {
    name: 'cluster, every card loose',
    build: (ctx) => {
      const s = play(goTo(room(ctx), ctx, 'gather'), ctx, add(A, 'a'), add(B, 'b'), add(C, 'c'));
      return goTo(play(s, ctx, by(F, { type: 'cards/reveal', force: false })), ctx, 'cluster');
    },
    phase: 'cluster',
    ready: false,
    primary: null,
    checks: { themed: 'In a theme: 0 of 3 cards', themes: 'Themes named: 0' },
    notReady: 'Cards not in a theme: 3.',
  },
  {
    name: 'cluster, every card themed',
    build: (ctx) => clustered(ctx).s,
    phase: 'cluster',
    ready: true,
    primary: null,
    checks: { themed: 'In a theme: 4 of 4 cards', themes: 'Themes named: 2' },
  },
  {
    name: 'cluster, every revealed card themed but a late card waits face down',
    build: (ctx) => play(clustered(ctx).s, ctx, add(F, 'late')),
    phase: 'cluster',
    ready: false,
    primary: null,
    checks: { themed: 'In a theme: 4 of 4 cards', themes: 'Themes named: 2' },
    notReady: 'Cards not in a theme: 1.',
  },
  {
    name: 'vote, open',
    build: (ctx) => voted(ctx).open,
    phase: 'vote',
    ready: false,
    primary: 'voting/close',
    checks: { spent: `0 of 4 have spent all ${DEFAULT_RULES.pebbles} pebbles` },
    notReady: 'Not everyone has spent their pebbles (4 to go).',
  },
  {
    name: 'vote, closed with topics to go',
    build: (ctx) => voted(ctx).closed,
    phase: 'vote',
    ready: false,
    primary: 'topic/start',
    checks: { closed: 'Voting closed', discussed: 'Topics discussed: 0 of 2' },
    notReady: 'Topics still to discuss: 2.',
  },
  {
    name: 'vote, a topic running',
    build: (ctx) => {
      const { closed, t1 } = voted(ctx);
      return play(closed, ctx, by(F, { type: 'topic/start', theme: t1 }));
    },
    phase: 'vote',
    ready: false,
    primary: 'topic/end',
    checks: { closed: 'Voting closed', topic: 'Now discussing: First' },
    notReady: 'Topics still to discuss: 2.',
  },
  {
    name: 'vote, every topic discussed',
    build: (ctx) => {
      const { closed, t1, t2 } = voted(ctx);
      return play(
        closed,
        ctx,
        by(F, { type: 'topic/start', theme: t1 }),
        by(F, { type: 'topic/start', theme: t2 }),
        by(F, { type: 'topic/end' }),
      );
    },
    phase: 'vote',
    ready: true,
    primary: null,
    checks: { closed: 'Voting closed', discussed: 'Topics discussed: 2 of 2' },
  },
  {
    name: 'vote, closed with no pebbles cast',
    build: (ctx) => play(goTo(clustered(ctx).s, ctx, 'vote'), ctx, by(F, { type: 'voting/close' })),
    phase: 'vote',
    ready: true,
    primary: null,
    checks: { closed: 'Voting closed', discussed: 'Topics discussed: 0 of 0' },
  },
  {
    name: 'actions, no next facilitator yet',
    build: (ctx) => goTo(room(ctx), ctx, 'actions'),
    phase: 'actions',
    ready: true,
    primary: 'next/spin',
    checks: { planted: 'Flags planted: 0', drafts: 'No drafts left', next: 'Next facilitator chosen' },
  },
  {
    name: 'actions, a draft still on the board',
    build: (ctx) => play(goTo(room(ctx), ctx, 'actions'), ctx, by(F, { type: 'next/set', player: A }), by(A, { type: 'action/draft', outcome: 'Do it' })),
    phase: 'actions',
    ready: false,
    primary: null,
    checks: { planted: 'Flags planted: 0', drafts: 'Drafts still on the board: 1', next: 'Next facilitator chosen' },
    notReady: 'Drafts still on the board: 1.',
  },
  {
    name: 'actions, ready to finish',
    build: (ctx) => play(goTo(room(ctx), ctx, 'actions'), ctx, by(F, { type: 'next/spin' })),
    phase: 'actions',
    ready: true,
    primary: null,
    checks: { planted: 'Flags planted: 0', drafts: 'No drafts left', next: 'Next facilitator chosen' },
  },
  {
    name: 'done',
    build: (ctx) => goTo(room(ctx), ctx, 'done'),
    phase: 'done',
    ready: true,
    primary: null,
    checks: {},
  },
];

const sheets = (): [Row, RunSheet, RetroState][] =>
  ROWS.map((row) => {
    const s = row.build(testCtx());
    return [row, facilitator(s), s];
  });

describe('runSheet', () => {
  it.each(ROWS.map((r) => [r.name, r] as const))('%s', (_, row) => {
    const sheet = facilitator(row.build(testCtx()));
    expect(sheet.phase).toBe(row.phase);
    expect(sheet.ready).toBe(row.ready);
    expect(sheet.primary?.type ?? null).toBe(row.primary);
    expect(Object.fromEntries(sheet.checks.map((c) => [c.id, c.label]))).toEqual(row.checks);
    expect(sheet.checks.map((c) => c.id)).toEqual(Object.keys(row.checks));
    if (!sheet.ready && row.notReady !== undefined) expect(sheet.notReady).toBe(row.notReady);
  });

  it('keeps the mood check open for someone yet to log after a player who logged leaves', () => {
    const ctx = testCtx();
    const left = play(room(ctx), ctx, ...moods(F, A, B), [ROOM, { type: 'player/presence', player: A, present: false }]);
    const sheet = facilitator(left);
    expect(sheet).toMatchObject({ ready: false, pulse: '3/4 moods', notReady: 'Not everyone has logged a mood (1 to go). Moving on closes the mood check.' });
    expect(sheet.checks.find((c) => c.id === 'moods')).toMatchObject({ label: '3 of 4 logged a mood', done: 3, of: 4, ok: false });
    expect(facilitator(play(left, ctx, ...moods(C))).ready).toBe(true);
  });

  it('says everyone has logged only when they have, once the mood check is closed', () => {
    const close = by(F, { type: 'moods/close' });
    const line = (...who: (typeof F)[]) => {
      const sheet = facilitator(play(room(testCtx()), testCtx(), ...moods(...who), close));
      return sheet.ready ? sheet.readyLine : null;
    };
    expect(line(A)).toBe('Mood check closed.');
    expect(line(F, A, B)).toBe('Mood check closed.');
    expect(line(...EVERYONE)).toBe('Everyone has logged a mood.');
  });

  it('says voting is still open, not 0 to go, once everyone has spent their pebbles', () => {
    const ctx = testCtx();
    const { s, t1 } = clustered(ctx);
    const casts = EVERYONE.flatMap((p) => Array.from({ length: DEFAULT_RULES.pebbles }, () => by(p, { type: 'vote/cast', theme: t1 })));
    const sheet = facilitator(play(goTo(s, ctx, 'vote'), ctx, ...casts));
    expect(sheet.checks[0]).toMatchObject({ done: 4, of: 4, ok: true });
    expect(sheet).toMatchObject({ ready: false, notReady: 'Voting is still open.' });
  });

  it('adds a topic off the agenda to the count and keeps the agenda to go', () => {
    const ctx = testCtx();
    const { s, t1, t2 } = clustered(ctx);
    const closed = play(goTo(s, ctx, 'vote'), ctx, by(A, { type: 'vote/cast', theme: t1 }), by(F, { type: 'voting/close' }));
    const running = play(closed, ctx, by(F, { type: 'topic/start', theme: t2 }));
    const during = facilitator(running);
    expect(during.checks[1]).toMatchObject({ label: 'Now discussing: Second', done: 0, of: 2, sub: 'More on the agenda: 1.' });
    expect(during.primary?.type).toBe('topic/end');
    const after = facilitator(play(running, ctx, by(F, { type: 'topic/end' })));
    expect(after.checks[1]).toMatchObject({ label: 'Topics discussed: 1 of 2', done: 1, of: 2, ok: false });
    expect(after.primary?.event).toEqual({ type: 'topic/start', theme: t1 });
    expect(after.ready).toBe(false);
  });

  it('counts a discussed topic once while it runs again', () => {
    const ctx = testCtx();
    const { closed, t1 } = voted(ctx);
    const start = by(F, { type: 'topic/start', theme: t1 });
    const topicCheck = (s: RetroState) => facilitator(s).checks.find((c) => c.id === 'topic');
    const first = play(closed, ctx, start);
    const again = play(first, ctx, by(F, { type: 'topic/end' }), start);
    expect(topicCheck(first)).toMatchObject({ done: 0, of: 2 });
    expect(topicCheck(again)).toEqual(topicCheck(first));
  });

  it.each([
    [1, '1 minute of quiet writing.'],
    [8, '8 minutes of quiet writing.'],
    [10, '10 minutes of quiet writing.'],
  ])('reads the quiet writing time from the plan: %i', (gather, line) => {
    const ctx = testCtx();
    const s = play(room(ctx), ctx, by(F, { type: 'agenda/set', minutes: { context: 5, review: 5, gather, cluster: 10, vote: 20, actions: 10 } }));
    expect(facilitator(goTo(s, ctx, 'gather')).say).toBe(`${line} One idea per card. Nobody sees text until I reveal.`);
  });

  it('covers every phase both in progress and ready', () => {
    const seen = new Set(ROWS.map((r) => `${r.phase} ${r.ready}`));
    for (const phase of ['context', 'review', 'gather', 'cluster', 'vote', 'actions'] as const) {
      expect(seen).toContain(`${phase} true`);
      expect(seen).toContain(`${phase} false`);
    }
  });

  it('offers a primary the rules accept in that view', () => {
    for (const [row, sheet, s] of sheets()) {
      for (const p of [sheet.primary, sheet.finish]) {
        if (p !== null) expect(can(project(s, F), p.type), row.name).toEqual({ ok: true });
      }
    }
  });

  it('starts the next agenda topic with an event the reducer takes', () => {
    const ctx = testCtx();
    const { closed, t1 } = voted(ctx);
    const sheet = facilitator(closed);
    expect(sheet.primary?.event).toEqual({ type: 'topic/start', theme: t1 });
    expect(sheet.primary?.label).toBe('Start topic: First');
    if (sheet.primary?.event == null) throw new Error('topic/start should be complete');
    expect(play(closed, ctx, by(F, sheet.primary.event)).topic?.theme).toBe(t1);
  });

  it('names the label but never a count on the reveal button', () => {
    const [, sheet] = sheets().find(([r]) => r.name === 'gather, cards face down after a step') ?? [];
    expect(sheet?.primary?.label).toBe('Reveal cards');
    expect(sheet?.checks[0]?.sub).toContain(`every ${LIMITS.pendingStepMs / 1000} seconds`);
    expect(sheet?.checks[0]?.sub).toContain(`${LIMITS.revealMinCards} cards from ${LIMITS.revealMinAuthors} people`);
  });

  it('puts Finish in the Next slot in every actions state, a draft left or not', () => {
    const find = (name: string) => sheets().find(([r]) => r.name === name)?.[1];
    const drafts = find('actions, a draft still on the board');
    const ready = find('actions, ready to finish');
    const spin = find('actions, no next facilitator yet');
    expect(drafts?.next).toBeNull();
    expect(drafts?.finish).toEqual(ready?.finish);
    expect(ready?.finish).toMatchObject({ type: 'retro/finish', event: null, soft: false });
    expect(ready?.finish?.irreversible).toBe(COPY.irreversible['retro/finish']);
    expect(spin?.finish).toEqual(ready?.finish);
  });

  it('gives the strip a room-total pulse and the finished primary its done label', () => {
    const want: Readonly<Record<string, readonly [string | null, string | null]>> = {
      'context, nobody has logged': ['0/4 moods', null],
      'context, everyone has logged': ['4/4 moods', null],
      'context, mood check closed early': [null, 'Mood check closed'],
      'review, no signposts pasted': [null, null],
      'review, one of two decided': ['1/2 decided', null],
      'review, every signpost decided': ['2/2 decided', null],
      'gather, cards face down after a step': ['Face down: 3', null],
      'gather, others still counted from the last step': ['Face down: 1', null],
      'gather, revealed': ['Revealed: 4', 'Cards revealed: 4'],
      'gather, more written after a reveal': ['Face down: 1', null],
      'cluster, every card loose': ['3 loose', null],
      'cluster, every card themed': ['0 loose', null],
      'cluster, every revealed card themed but a late card waits face down': ['0 loose', null],
      'vote, open': ['0/4 voted', null],
      'vote, closed with topics to go': ['0/2 topics', null],
      'vote, a topic running': ['Topic on now', null],
      'vote, every topic discussed': ['2/2 topics', null],
      'vote, closed with no pebbles cast': ['0/0 topics', null],
      'actions, no next facilitator yet': ['0 flags', null],
      'actions, a draft still on the board': ['0 flags', null],
      'actions, ready to finish': ['0 flags', null],
      done: ['notes ready', null],
    };
    expect(Object.fromEntries(sheets().map(([row, sheet]) => [row.name, [sheet.pulse, sheet.primaryDone]]))).toEqual(want);
  });

  it('counts the cards still face down, so cluster can offer their reveal', () => {
    const ctx = testCtx();
    const s = clustered(ctx).s;
    expect(facilitator(s).waiting).toBe(0);
    expect(facilitator(play(s, ctx, add(F, 'late'))).waiting).toBe(1);
    expect(can(project(s, F), 'cards/reveal').ok).toBe(true);
  });

  it('keeps the finish slot empty outside actions', () => {
    for (const [row, sheet] of sheets()) if (row.phase !== 'actions') expect(sheet.finish, row.name).toBeNull();
  });

  it('lets the facilitator pick among tied topics instead of choosing for them', () => {
    const ctx = testCtx();
    const { closed, t1, t2 } = voted(ctx);
    const view = project(closed, F);
    if (view.votes.kind !== 'closed') throw new Error('voting should be closed');
    const tied = { ...view, votes: { ...view.votes, agenda: { kind: 'pick' as const, sure: [], tied: [t1, t2], slots: 1 } } };
    const sheet = runSheet(tied, ctx.now);
    expect(sheet.primary).toMatchObject({ type: 'topic/start', event: null, label: 'Pick a tied topic' });
    expect(sheet.ready).toBe(false);
    expect(sheet.pick).toEqual([
      { theme: t1, name: 'First' },
      { theme: t2, name: 'Second' },
    ]);
    // Two tie slots: once one tied theme starts, the choices shrink to the rest, so a spent pick is not offered again.
    const twoSlots = { ...tied, votes: { ...tied.votes, agenda: { ...tied.votes.agenda, slots: 2 } } };
    expect(runSheet({ ...twoSlots, discussed: [t1] }, ctx.now).pick).toEqual([{ theme: t2, name: 'Second' }]);
    const started = runSheet({ ...tied, discussed: [t1] }, ctx.now);
    expect(started.pick).toEqual([]);
    expect(started.primary).toBeNull();
    expect(started.ready).toBe(true);
  });

  it('shows the running topic as the one timer and extends the topic', () => {
    const ctx = testCtx();
    const { closed, t1 } = voted(ctx);
    const running = play(closed, ctx, by(F, { type: 'topic/start', theme: t1 }));
    ctx.now += 60_000;
    const sheet = facilitator(running, ctx.now);
    expect(sheet.clock).toEqual({ of: 'topic', leftMs: TOPIC_MS - 60_000, durationMs: TOPIC_MS, extend: 'topic/extend' });
    const longer = play(running, ctx, by(F, { type: 'topic/extend', ms: 60_000 }));
    expect(facilitator(longer, ctx.now).clock?.leftMs).toBe(TOPIC_MS);
    expect(facilitator(longer, ctx.now + 10 * TOPIC_MS).clock?.leftMs).toBe(-9 * TOPIC_MS);
  });

  it('reads the pebble count and the topic length from the room\u2019s rules, not LIMITS', () => {
    const ctx = testCtx();
    const { s, t1 } = clustered(ctx);
    const rules = { ...DEFAULT_RULES, pebbles: 5, topicMinutes: 9 };
    const open = goTo(play(s, ctx, by(F, { type: 'rules/set', rules })), ctx, 'vote');
    const sheet = facilitator(open, ctx.now);
    expect(sheet.say).toBe('Spend your 5 pebbles. Tallies stay hidden until I close voting. Then we take the top themes one at a time.');
    expect(sheet.checks[0]?.label).toBe('0 of 4 have spent all 5 pebbles');
    const running = play(open, ctx, by(A, { type: 'vote/cast', theme: t1 }), by(F, { type: 'voting/close' }), by(F, { type: 'topic/start', theme: t1 }));
    expect(facilitator(running, ctx.now).clock).toMatchObject({ of: 'topic', durationMs: 9 * 60_000 });
  });

  it('starts the phase clock from the plan\u2019s minutes', () => {
    const ctx = testCtx();
    const s = goTo(play(room(ctx), ctx, by(F, { type: 'agenda/set', minutes: { context: 5, review: 5, gather: 13, cluster: 10, vote: 20, actions: 10 } })), ctx, 'gather');
    expect(facilitator(s, ctx.now).clock).toMatchObject({ of: 'phase', leftMs: 13 * 60_000, state: 'running' });
  });

  it('shows the phase timer otherwise, idle, running and paused', () => {
    const ctx = testCtx();
    const set = play(room(ctx), ctx, by(F, { type: 'timer/set', durationMs: 120_000 }));
    expect(facilitator(set, ctx.now).clock).toEqual({ of: 'phase', leftMs: 120_000, durationMs: 120_000, state: 'idle', extend: 'timer/extend' });
    const running = play(set, ctx, by(F, { type: 'timer/resume' }));
    expect(facilitator(running, ctx.now + 30_000).clock).toMatchObject({ leftMs: 90_000, state: 'running' });
    ctx.now += 30_000;
    const paused = play(running, ctx, by(F, { type: 'timer/pause' }));
    expect(facilitator(paused, ctx.now + 999_999).clock).toMatchObject({ leftMs: 90_000, state: 'paused' });
    expect(can(project(paused, F), facilitator(paused).clock?.extend ?? 'timer/extend')).toEqual({ ok: true });
  });

  it('has no clock once the retro is done', () => {
    for (const [row, sheet] of sheets()) expect(sheet.clock === null, row.name).toBe(row.phase === 'done');
  });

  it('offers the spin as a soft step', () => {
    const sheet = sheets().find(([r]) => r.name === 'actions, no next facilitator yet')?.[1];
    expect(sheet?.primary).toMatchObject({ type: 'next/spin', soft: true, irreversible: null });
  });

  it('fills every placeholder', () => {
    for (const [row, sheet] of sheets()) expect(JSON.stringify(sheet), row.name).not.toMatch(/\{\w+\}/);
  });

  it('holds room totals only: no player id or name in any sheet outside the hands queue (D5)', () => {
    const banned = EVERYONE.flatMap((p) => [p, joined(p).name, joined(p).initials]);
    for (const [row, sheet] of sheets()) {
      // The queue names its people by design (T69); it is the one field allowed to.
      const { hands: _hands, ...rest } = sheet;
      const json = JSON.stringify(rest);
      for (const word of banned) expect(json.includes(word), `${row.name} holds ${word}`).toBe(false);
    }
  });
});

describe('hands up', () => {
  const running = (ctx: TestCtx) => {
    const { closed, t1 } = voted(ctx);
    return play(closed, ctx, by(F, { type: 'topic/start', theme: t1 }));
  };

  it('lists the queue in order with names and colours while a topic runs', () => {
    const ctx = testCtx();
    const s = play(running(ctx), ctx, by(C, { type: 'hand/raise' }), by(A, { type: 'hand/raise' }));
    expect(facilitator(s).hands).toEqual([
      { player: C, name: 'Cyd', colour: joined(C).colour },
      { player: A, name: 'Ana', colour: joined(A).colour },
    ]);
  });

  it('is empty in every row, where no hand is raised or no topic runs', () => {
    for (const [row, sheet] of sheets()) expect(sheet.hands, row.name).toEqual([]);
  });

  it('empties when the topic ends', () => {
    const ctx = testCtx();
    const s = play(running(ctx), ctx, by(B, { type: 'hand/raise' }), by(F, { type: 'topic/end' }));
    expect(facilitator(s).hands).toEqual([]);
  });
});

describe('the health check at the campfire', () => {
  const withCheck = (ctx: TestCtx) => play(room(ctx), ctx, by(F, { type: 'health/set', statements: HEALTH_BANK.slice(0, 5) }));
  const answer = (s: RetroState, ctx: TestCtx, ...who: (typeof F)[]) =>
    play(s, ctx, ...who.map((p) => by(p, { type: 'health/score', statement: s.health.statements[0]!.id, score: 4 })));

  it('closes after the moods, with its own count, warning and irreversible line', () => {
    const ctx = testCtx();
    const open = answer(withCheck(ctx), ctx, A);
    expect(facilitator(open)).toMatchObject({
      primary: { type: 'moods/close' },
      pulse: '0/4 moods',
      ready: false,
      notReady: 'Not everyone has logged a mood (4 to go). Moving on closes the mood check. Not everyone has answered the health check (3 to go). Moving on closes it.',
    });
    const moodsDone = play(open, ctx, by(F, { type: 'moods/close' }));
    const sheet = facilitator(moodsDone);
    expect(sheet).toMatchObject({ primary: { type: 'health/close', event: { type: 'health/close' } }, pulse: '1/4 health', ready: false, notReady: 'Not everyone has answered the health check (3 to go). Moving on closes it.' });
    expect(sheet.primary?.irreversible).toBe('Cannot be undone. Everyone sees the totals for each statement 3 or more scored.');
    expect(sheet.checks.at(-1)).toMatchObject({ id: 'health', label: '1 of 4 answered the health check', done: 1, of: 4, ok: false });
  });

  it('is ready once everyone has answered, and done once closed', () => {
    const ctx = testCtx();
    const all = answer(play(withCheck(ctx), ctx, by(F, { type: 'moods/close' })), ctx, ...EVERYONE);
    expect(facilitator(all)).toMatchObject({ ready: true, primary: { type: 'health/close' } });
    expect(facilitator(play(all, ctx, by(F, { type: 'health/close' })))).toMatchObject({ ready: true, primary: null, primaryDone: 'Checks closed', checks: [{ id: 'purpose' }, { id: 'moods' }, { id: 'health', ok: true, label: 'Health check closed' }] });
  });
});

// T61's hand-off. It merges separately, so this runs once the file is in the repo.
const SPEC = join(import.meta.dirname, '../../art/facilitator/spec.json');

type SpecCheck = { id: string; label: string; sub?: string; remainingLabel?: string; afterRevealLabel?: string };
type SpecPrimary = { type: string; label: string };

describe.skipIf(!existsSync(SPEC))('copy matches art/facilitator/spec.json', () => {
  const spec = existsSync(SPEC) ? JSON.parse(readFileSync(SPEC, 'utf8')) : { phases: {}, irreversible: {} };
  const copy: Record<string, any> = COPY.phases;

  const pairs: [string, unknown, unknown][] = [];
  for (const [phase, p] of Object.entries<any>(spec.phases)) {
    const c = copy[phase];
    pairs.push([`${phase}.say`, p.say, c.say]);
    if (p.empty !== undefined) pairs.push([`${phase}.empty`, p.empty, c.empty]);
    if (p.closedReadyLine !== undefined) pairs.push([`${phase}.closedReadyLine`, p.closedReadyLine, c.closedReadyLine]);
    if (p.readyLine !== undefined) pairs.push([`${phase}.readyLine`, p.readyLine, c.readyLine]);
    if (typeof p.notReady === 'string') pairs.push([`${phase}.notReady`, p.notReady, c.notReady]);
    else for (const [k, v] of Object.entries(p.notReady ?? {})) pairs.push([`${phase}.notReady.${k}`, v, c.notReady[k]]);
    const checks: SpecCheck[] = Array.isArray(p.checks) ? p.checks : Object.values<SpecCheck[]>(p.checks).flat();
    for (const ch of checks) {
      for (const field of ['label', 'sub', 'remainingLabel', 'afterRevealLabel'] as const) {
        if (ch[field] !== undefined) pairs.push([`${phase}.checks.${ch.id}.${field}`, ch[field], c.checks[ch.id]?.[field]]);
      }
    }
    if (p.primary !== null && 'type' in p.primary) pairs.push([`${phase}.primary.label`, p.primary.label, c.primary.label]);
    else for (const [k, pr] of Object.entries<SpecPrimary>(p.primary ?? {})) pairs.push([`${phase}.primary.${k}`, pr.label, c.primary[k]?.label]);
    if (typeof p.pulse === 'string') pairs.push([`${phase}.pulse`, p.pulse, c.pulse]);
    else for (const [k, v] of Object.entries(p.pulse ?? {})) pairs.push([`${phase}.pulse.${k}`, v, c.pulse?.[k]]);
    if (p.primary?.doneLabel !== undefined) pairs.push([`${phase}.primary.doneLabel`, p.primary.doneLabel, c.primary.doneLabel]);
    if (p.primary?.doneLabel !== undefined && phase === 'context') {
      pairs.push(['context.primary.doneLabel', p.primary.doneLabel, c.checks.moods.closedLabel]);
    }
  }
  for (const [type, line] of Object.entries(COPY.irreversible)) pairs.push([`irreversible.${type}`, spec.irreversible[type], line]);

  it.each(pairs)('%s', (_, want, got) => {
    expect(got).toBe(want);
  });});
