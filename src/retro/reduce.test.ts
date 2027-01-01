import { describe, expect, test } from 'vitest';
import { initialState } from './initial';
import { reduce } from './reduce';
import { RULES } from './rules';
import {
  A,
  B,
  C,
  F,
  ROOM,
  add,
  as,
  attempt,
  clustered,
  goTo,
  outcome,
  play,
  room,
  testCtx,
  SAMPLE,
  PLAYER_TYPES,
  ownedBy,
  dueOn,
} from './testkit';
import {
  OPEN_PHASES,
  PHASES,
  type CardId,
  type DraftId,
  type PlayerEventType,
  type ActionPatch,
  type PlayerId,
  type RetroEvent,
  type RetroState,
  type ThemeId,
} from './types';

const BRIEF_FACILITATOR_ONLY = [
  'phase/advance',
  'phase/back',
  'timer/set',
  'timer/extend',
  'timer/pause',
  'timer/resume',
  'cards/reveal',
  'moods/close',
  'voting/close',
  'topic/start',
  'topic/extend',
  'topic/end',
  'topic/note',
  'facilitator/handover',
  'next/set',
  'next/spin',
  'player/remove',
  'room/purpose',
  'room/icebreaker',
  'previous/set',
  'room/close',
  'authors/reveal',
  'retro/finish',
  'agenda/set',
  'rules/set',
  'format/set',
  'confidence/close',
  'rating/close',
  'nudge/dismiss',
  'health/set',
  'health/close',
].sort();

/** The state's data, minus the fields a phase change is meant to touch. */
function data(s: RetroState) {
  const { phase: _p, timer: _t, ...rest } = s;
  return rest;
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

describe('gates', () => {
  test('the facilitator-only set is exactly the brief list', () => {
    const facilitatorOnly = PLAYER_TYPES.filter((t) => RULES[t].who === 'facilitator').sort();
    expect(facilitatorOnly).toEqual(BRIEF_FACILITATOR_ONLY);
  });

  test('every facilitator-only event from a player is rejected and changes nothing', () => {
    const ctx = testCtx();
    for (const phase of PHASES) {
      const s = goTo(room(ctx), ctx, phase);
      const before = structuredClone(s);
      for (const type of BRIEF_FACILITATOR_ONLY as PlayerEventType[]) {
        expect(outcome(attempt(s, ctx, as(A), SAMPLE[type])), `${type} in ${phase}`).toBe(
          'not-facilitator',
        );
      }
      expect(s).toEqual(before);
    }
  });

  test('each event opens in the phases the brief and D10 set', () => {
    const trail = OPEN_PHASES.join(' ');
    const anyOpen = PLAYER_TYPES.filter((t) => RULES[t].phases.join(' ') === trail).sort();
    expect(anyOpen).toEqual(
      [
        'agenda/set',
        'authors/reveal',
        'crystal/clear',
        'crystal/place',
        'facilitator/handover',
        'phase/advance',
        'player/remove',
        'room/icebreaker',
        'room/purpose',
        'timer/extend',
        'timer/pause',
        'timer/resume',
        'timer/set',
      ].sort(),
    );
    const limited = Object.fromEntries(
      PLAYER_TYPES.flatMap((t) => {
        const phases = RULES[t].phases;
        return phases.join(' ') === trail ? [] : [[t, phases.join(' ')]];
      }),
    );
    expect(limited).toEqual({
      'card/add': 'gather cluster',
      'card/edit': 'gather cluster',
      'card/delete': 'gather cluster',
      'cards/reveal': 'gather cluster',
      'card/assign': 'cluster',
      'theme/create': 'cluster',
      'theme/rename': 'cluster',
      'theme/merge': 'cluster',
      'clarify/ping': 'cluster vote',
      'mood/log': 'context',
      'moods/close': 'context',
      'health/set': 'context',
      'health/score': 'context',
      'health/close': 'context',
      'previous/set': 'context review',
      'format/set': 'context review',
      'rules/set': 'context review gather cluster',
      'previous/mark': 'review',
      'vote/cast': 'vote',
      'vote/take': 'vote',
      'voting/close': 'vote',
      'topic/start': 'vote',
      'topic/extend': 'vote',
      'topic/end': 'vote',
      'topic/note': 'vote',
      'hand/raise': 'vote',
      'hand/lower': 'vote',
      'action/draft': 'actions',
      'action/edit': 'actions',
      'action/plant': 'actions',
      'action/remove': 'actions',
      'confidence/vote': 'actions',
      'confidence/close': 'actions',
      'rating/give': 'actions',
      'rating/close': 'actions',
      'nudge/dismiss': 'actions',
      'next/set': 'actions',
      'next/spin': 'actions',
      'retro/finish': 'actions',
      'room/close': PHASES.join(' '),
      'phase/back': PHASES.join(' '),
    });
  });

  test('every phase-limited event is rejected outside its phases with where it opens', () => {
    const ctx = testCtx();
    for (const phase of PHASES) {
      const s = goTo(room(ctx), ctx, phase);
      for (const type of PLAYER_TYPES) {
        const phases = RULES[type].phases;
        if (phases.includes(phase)) continue;
        const r = attempt(s, ctx, as(F), SAMPLE[type]);
        expect(r.ok ? null : r.error, `${type} in ${phase}`).toEqual({
          code: 'wrong-phase',
          opensIn: phases,
        });
      }
    }
  });

  test('card writes open in gather and cluster only (D10)', () => {
    const ctx = testCtx();
    for (const phase of PHASES) {
      const s = goTo(room(ctx), ctx, phase);
      const r = attempt(s, ctx, as(A), SAMPLE['card/add']);
      if (phase === 'gather' || phase === 'cluster') {
        expect(r.ok, phase).toBe(true);
      } else {
        expect(r.ok ? null : r.error, phase).toEqual({
          code: 'wrong-phase',
          opensIn: ['gather', 'cluster'],
        });
      }
    }
  });

  test('a removed player is rejected before any phase or role check', () => {
    const ctx = testCtx();
    const s = play(room(ctx), ctx, [as(F), { type: 'player/remove', player: A }]);
    expect(outcome(attempt(s, ctx, as(A), SAMPLE['card/add']))).toBe('not-a-player');
    expect(outcome(attempt(s, ctx, as(A), SAMPLE['voting/close']))).toBe('not-a-player');
    expect(outcome(attempt(s, ctx, as(A), SAMPLE['mood/log']))).toBe('not-a-player');
    expect(outcome(attempt(s, ctx, as('stranger' as PlayerId), SAMPLE['mood/log']))).toBe(
      'not-a-player',
    );
  });

  test('room events come only from the room and player events only from players', () => {
    const ctx = testCtx();
    const s = room(ctx);
    const join = { type: 'player/join', player: 'p-new' as PlayerId, name: 'N', initials: 'NN', colour: '#BDE0FE' } as const;
    expect(outcome(attempt(s, ctx, as(F), join))).toBe('wrong-actor');
    expect(outcome(attempt(s, ctx, ROOM, SAMPLE['mood/log']))).toBe('wrong-actor');
  });

  test('a closed room rejects every event, room events included', () => {
    const ctx = testCtx();
    const s = play(room(ctx), ctx, [as(F), { type: 'room/close' }]);
    expect(outcome(attempt(s, ctx, as(F), SAMPLE['phase/advance']))).toBe('room-closed');
    expect(outcome(attempt(s, ctx, as(A), SAMPLE['mood/log']))).toBe('room-closed');
    expect(outcome(attempt(s, ctx, ROOM, { type: 'player/presence', player: A, present: false }))).toBe(
      'room-closed',
    );
  });
});

describe('phases', () => {
  test('advancing to the end and back again loses no data', () => {
    const ctx = testCtx();
    let s = play(room(ctx), ctx, [as(A), { type: 'mood/log', mood: 3 }]);
    s = play(goTo(s, ctx, 'gather'), ctx, add(A, 'a1'), add(B, 'b1'), add(C, 'c1'));
    s = play(goTo(s, ctx, 'cluster'), ctx, [as(F), { type: 'cards/reveal', force: false }]);
    const [x, y] = s.revealed;
    s = play(s, ctx, add(A, 'kept draft'), [
      as(B),
      { type: 'theme/create', name: 'T', cards: [x!.id, y!.id] },
    ]);
    s = play(goTo(s, ctx, 'vote'), ctx, [as(A), { type: 'vote/cast', theme: s.themes[0]!.id }]);
    s = play(goTo(s, ctx, 'actions'), ctx, [as(A), { type: 'action/draft', outcome: 'ship it' }]);
    const before = data(s);
    expect(data(goTo(goTo(s, ctx, 'context'), ctx, 'actions'))).toEqual(before);
  });

  test('there is no phase after actions and none before context', () => {
    const ctx = testCtx();
    const s = room(ctx);
    expect(outcome(attempt(s, ctx, as(F), SAMPLE['phase/back']))).toBe('no-previous-phase');
    expect(outcome(attempt(goTo(s, ctx, 'actions'), ctx, as(F), SAMPLE['phase/advance']))).toBe(
      'no-next-phase',
    );
  });

  test('leaving context stamps startedAt once', () => {
    const ctx = testCtx();
    let s = room(ctx);
    expect(s.startedAt).toBeNull();
    ctx.now = 5_000;
    s = goTo(s, ctx, 'review');
    expect(s.startedAt).toBe(5_000);
    ctx.now = 9_000;
    s = goTo(goTo(s, ctx, 'context'), ctx, 'gather');
    expect(s.startedAt).toBe(5_000);
  });

  test('leaving context closes moods for good, even after stepping back', () => {
    const ctx = testCtx();
    let s = play(room(ctx), ctx, [as(A), { type: 'mood/log', mood: 1 }]);
    s = goTo(goTo(s, ctx, 'gather'), ctx, 'context');
    expect(s.moodsClosed).toBe(true);
    expect(outcome(attempt(s, ctx, as(B), { type: 'mood/log', mood: 2 }))).toBe('moods-closed');
  });

  const by = (type: 'phase/back' | 'phase/advance' | 'timer/pause' | 'timer/resume') => [as(F), { type }] as const;

  test('advancing starts the next phase timer', () => {
    const ctx = testCtx();
    ctx.now = 5_000;
    const s = goTo(room(ctx), ctx, 'vote');
    expect(s.timer).toEqual({ kind: 'running', durationMs: 20 * 60_000, endsAt: 5_000 + 20 * 60_000 });
  });

  test('a running phase timer takes up where it was left after back and return', () => {
    const ctx = testCtx();
    const gather = goTo(room(ctx), ctx, 'gather');
    ctx.now += 120_000;
    const away = play(gather, ctx, by('phase/back'));
    ctx.now += 900_000;
    expect(play(away, ctx, by('phase/advance')).timer).toEqual({ kind: 'running', durationMs: 600_000, endsAt: ctx.now + 480_000 });
  });

  test('a paused phase timer is still paused, at the same place, after back and return', () => {
    const ctx = testCtx();
    const gather = goTo(room(ctx), ctx, 'gather');
    ctx.now += 120_000;
    const paused = play(gather, ctx, by('timer/pause'));
    const away = play(paused, ctx, by('phase/back'));
    ctx.now += 60_000;
    expect(play(away, ctx, by('phase/advance')).timer).toEqual({ kind: 'paused', durationMs: 600_000, remainingMs: 480_000 });
  });

  test('back leaves an unstarted timer unstarted, and advancing from it changes only the next one', () => {
    const ctx = testCtx();
    const s = play(room(ctx), ctx, [as(F), { type: 'timer/set', durationMs: 90_000 }], by('phase/advance'), by('phase/back'));
    expect(s.timer).toEqual({ kind: 'idle', durationMs: 90_000 });
  });
});

describe('timer', () => {
  test('resume starts an idle timer, pause keeps what is left, extend adds to it', () => {
    const ctx = testCtx();
    let s = play(room(ctx), ctx, [as(F), { type: 'timer/set', durationMs: 60_000 }]);
    ctx.now = 10_000;
    s = play(s, ctx, [as(F), { type: 'timer/resume' }]);
    expect(s.timer).toEqual({ kind: 'running', durationMs: 60_000, endsAt: 70_000 });
    expect(outcome(attempt(s, ctx, as(F), { type: 'timer/resume' }))).toBe('timer-state');
    ctx.now = 30_000;
    s = play(s, ctx, [as(F), { type: 'timer/pause' }], [as(F), { type: 'timer/extend', ms: 5_000 }]);
    expect(s.timer).toEqual({ kind: 'paused', durationMs: 65_000, remainingMs: 45_000 });
    expect(outcome(attempt(s, ctx, as(F), { type: 'timer/pause' }))).toBe('timer-state');
    ctx.now = 100_000;
    s = play(s, ctx, [as(F), { type: 'timer/resume' }]);
    expect(s.timer).toEqual({ kind: 'running', durationMs: 65_000, endsAt: 145_000 });
  });

  test('set keeps a running timer running for the new length, and leaves an idle or paused one unstarted', () => {
    const ctx = testCtx();
    const set = [as(F), { type: 'timer/set', durationMs: 60_000 }] as const;
    const idle = play(room(ctx), ctx, set);
    expect(idle.timer).toEqual({ kind: 'idle', durationMs: 60_000 });
    const running = play(idle, ctx, [as(F), { type: 'timer/resume' }]);
    ctx.now = 30_000;
    const reset = play(running, ctx, set);
    expect(reset.timer).toEqual({ kind: 'running', durationMs: 60_000, endsAt: 90_000 });
    expect(play(reset, ctx, [as(F), { type: 'timer/pause' }], set).timer).toEqual({ kind: 'idle', durationMs: 60_000 });
  });

  test('a timer paused past its end keeps how far over it is, and extend takes that back first', () => {
    const ctx = testCtx();
    const running = play(room(ctx), ctx, [as(F), { type: 'timer/set', durationMs: 60_000 }], [as(F), { type: 'timer/resume' }]);
    ctx.now += 90_000;
    const paused = play(running, ctx, [as(F), { type: 'timer/pause' }]);
    expect(paused.timer).toEqual({ kind: 'paused', durationMs: 60_000, remainingMs: -30_000 });
    expect(play(paused, ctx, [as(F), { type: 'timer/extend', ms: 60_000 }]).timer).toEqual({ kind: 'paused', durationMs: 120_000, remainingMs: 30_000 });
  });

  test('a zero or fractional duration is rejected', () => {
    const ctx = testCtx();
    const s = room(ctx);
    expect(outcome(attempt(s, ctx, as(F), { type: 'timer/set', durationMs: 0 }))).toBe(
      'invalid-duration',
    );
    expect(outcome(attempt(s, ctx, as(F), { type: 'timer/extend', ms: 0.5 }))).toBe(
      'invalid-duration',
    );
  });
});

describe('reveal', () => {
  const gather = (seed = 1) => {
    const ctx = testCtx(seed);
    return { ctx, s: goTo(room(ctx), ctx, 'gather') };
  };

  test('reveals every pending card as one batch and empties the drafts', () => {
    const { ctx, s: g } = gather();
    const s = play(g, ctx, add(A, 'a1'), add(B, 'b1'), add(C, 'c1', 'ask'), [
      as(F),
      { type: 'cards/reveal', force: false },
    ]);
    expect(s.drafts).toEqual([]);
    expect(s.batches).toBe(1);
    expect(s.revealed.map((c) => c.text).sort()).toEqual(['a1', 'b1', 'c1']);
    expect(s.revealed.every((c) => c.batch === 1)).toBe(true);
    expect(s.revealed.find((c) => c.text === 'c1')?.column).toBe('ask');
  });

  test('cards added after a reveal stay pending until the next batch', () => {
    const { ctx, s: g } = gather();
    let s = play(g, ctx, add(A, 'a1'), add(B, 'b1'), add(C, 'c1'), [
      as(F),
      { type: 'cards/reveal', force: false },
    ]);
    s = play(goTo(s, ctx, 'cluster'), ctx, add(A, 'late'));
    expect(s.revealed.map((c) => c.text)).not.toContain('late');
    expect(s.drafts.map((d) => d.text)).toEqual(['late']);
    s = play(s, ctx, [as(F), { type: 'cards/reveal', force: true }]);
    expect(s.revealed.find((c) => c.text === 'late')?.batch).toBe(2);
  });

  test('a batch needs three cards from two authors unless forced', () => {
    const { ctx, s: g } = gather();
    const oneAuthor = play(g, ctx, add(A, 'a1'), add(A, 'a2'), add(A, 'a3'));
    const r = attempt(oneAuthor, ctx, as(F), { type: 'cards/reveal', force: false });
    expect(r.ok ? null : r.error).toEqual({ code: 'batch-too-small' });
    const twoCards = play(g, ctx, add(A, 'a1'), add(B, 'b1'));
    expect(outcome(attempt(twoCards, ctx, as(F), { type: 'cards/reveal', force: false }))).toBe(
      'batch-too-small',
    );
    const enough = play(g, ctx, add(A, 'a1'), add(A, 'a2'), add(B, 'b1'));
    expect(outcome(attempt(enough, ctx, as(F), { type: 'cards/reveal', force: false }))).toBe('ok');
    const single = play(g, ctx, add(A, 'a1'));
    expect(outcome(attempt(single, ctx, as(F), { type: 'cards/reveal', force: true }))).toBe('ok');
  });

  test('a forced reveal of nothing is rejected', () => {
    const { ctx, s } = gather();
    expect(outcome(attempt(s, ctx, as(F), { type: 'cards/reveal', force: true }))).toBe(
      'nothing-to-reveal',
    );
  });

  test('an unforced reveal answers the same with no drafts as with one', () => {
    const { ctx, s: g } = gather();
    const none = attempt(g, ctx, as(F), { type: 'cards/reveal', force: false });
    const one = attempt(play(g, ctx, add(A, 'a1')), ctx, as(F), { type: 'cards/reveal', force: false });
    expect(none.ok ? null : none.error).toEqual({ code: 'batch-too-small' });
    expect(one.ok ? null : one.error).toEqual(none.ok ? null : none.error);
  });

  test('the batch is shuffled before ids are minted', () => {
    const { ctx, s: g } = gather(7);
    const drafted = Array.from({ length: 10 }, (_, i) => `card ${i}`);
    let s = play(g, ctx, ...drafted.map((t, i) => add(i % 2 ? A : B, t)));
    s = play(s, ctx, [as(F), { type: 'cards/reveal', force: false }]);
    const shown = s.revealed.map((c) => c.text);
    expect(shown).not.toEqual(drafted);
    expect(shown.slice().sort()).toEqual(drafted.slice().sort());
    const byId = s.revealed
      .slice()
      .sort((x, y) => (x.id < y.id ? -1 : 1))
      .map((c) => c.text);
    expect(byId).toEqual(shown);
  });

  test('the order comes from ctx.random', () => {
    const order = (seed: number) => {
      const { ctx, s: g } = gather(seed);
      const s = play(
        g,
        ctx,
        ...Array.from({ length: 10 }, (_, i) => add(i % 2 ? A : B, `card ${i}`)),
        [as(F), { type: 'cards/reveal', force: false }],
      );
      return s.revealed.map((c) => c.text);
    };
    expect(order(1)).not.toEqual(order(2));
    expect(order(3)).toEqual(order(3));
  });

  test('no card event returns a revealed card to the pending pile', () => {
    const ctx = testCtx();
    const { s: locked, card } = clustered(ctx);
    const s = play(locked, ctx, [as(F), { type: 'authors/reveal' }]);
    const id = card('ana one');
    const after = [
      attempt(s, ctx, as(A), { type: 'card/edit', card: { kind: 'revealed', id }, text: 'new' }),
      attempt(s, ctx, as(A), { type: 'card/assign', card: id, theme: null }),
      attempt(s, ctx, as(A), { type: 'clarify/ping', card: id }),
      attempt(s, ctx, as(F), { type: 'cards/reveal', force: true }),
    ];
    for (const r of after) if (r.ok) expect(r.value.drafts).toEqual([]);
  });
});

describe('cards and authorship', () => {
  test('text is trimmed, and blank or over-long text is rejected', () => {
    const ctx = testCtx();
    const g = goTo(room(ctx), ctx, 'gather');
    const s = play(g, ctx, add(A, '  padded  '));
    expect(s.drafts[0]?.text).toBe('padded');
    expect(outcome(attempt(g, ctx, ...add(A, '   ')))).toBe('invalid-text');
    expect(outcome(attempt(g, ctx, ...add(A, 'x'.repeat(141))))).toBe('invalid-text');
    expect(outcome(attempt(g, ctx, ...add(A, 'x'.repeat(140))))).toBe('ok');
  });

  test('only the author may edit or delete a draft, and a stranger cannot tell it exists', () => {
    const ctx = testCtx();
    const s = play(goTo(room(ctx), ctx, 'gather'), ctx, add(A, 'mine'));
    const id = s.drafts[0]!.id;
    const edit = (who: PlayerId, draft: DraftId) =>
      attempt(s, ctx, as(who), { type: 'card/edit', card: { kind: 'draft', id: draft }, text: 'x' });
    const notMine = edit(B, id);
    const madeUp = edit(B, 'id-9999' as DraftId);
    expect(notMine).toEqual(madeUp);
    expect(outcome(notMine)).toBe('no-such-card');
    expect(outcome(attempt(s, ctx, as(F), { type: 'card/delete', card: { kind: 'draft', id } }))).toBe(
      'no-such-card',
    );
    const edited = edit(A, id);
    expect(edited.ok && edited.value.drafts[0]?.text).toBe('x');
    const deleted = attempt(s, ctx, as(A), { type: 'card/delete', card: { kind: 'draft', id } });
    expect(deleted.ok && deleted.value.drafts).toEqual([]);
  });

  test.each(['gather', 'cluster'] as const)('in %s a revealed card is locked for everyone before authors are revealed, whether or not it exists', (phase) => {
    const ctx = testCtx();
    const { s: c, card } = clustered(ctx);
    const s = phase === 'cluster' ? c : play(c, ctx, [as(F), { type: 'phase/back' }]);
    expect(s.phase).toBe(phase);
    for (const id of [card('ana one'), 'id-9999' as CardId]) {
      const ref = { kind: 'revealed', id } as const;
      for (const who of [A, B, F]) {
        expect(outcome(attempt(s, ctx, as(who), { type: 'card/edit', card: ref, text: 'x' })), who).toBe('card-locked');
        expect(outcome(attempt(s, ctx, as(who), { type: 'card/delete', card: ref })), who).toBe('card-locked');
      }
    }
  });

  test('once authors are revealed, only the author may edit or delete a revealed card', () => {
    const ctx = testCtx();
    const { s: locked, card } = clustered(ctx);
    const s = play(locked, ctx, [as(F), { type: 'authors/reveal' }]);
    const id = card('ana one');
    const ref = { kind: 'revealed', id } as const;
    const notMine = attempt(s, ctx, as(B), { type: 'card/edit', card: ref, text: 'x' });
    const madeUp = attempt(s, ctx, as(B), {
      type: 'card/edit',
      card: { kind: 'revealed', id: 'id-9999' as CardId },
      text: 'x',
    });
    expect(notMine).toEqual(madeUp);
    expect(outcome(attempt(s, ctx, as(B), { type: 'card/delete', card: ref }))).toBe('no-such-card');
    const deleted = attempt(s, ctx, as(A), { type: 'card/delete', card: ref });
    expect(deleted.ok && deleted.value.revealed.map((c) => c.id)).not.toContain(id);
  });

  test('editing a revealed card keeps its id, batch, position and theme', () => {
    const ctx = testCtx();
    const { s: locked, card } = clustered(ctx);
    const s = play(locked, ctx, [as(F), { type: 'authors/reveal' }]);
    const id = card('ana one');
    const r = attempt(s, ctx, as(A), {
      type: 'card/edit',
      card: { kind: 'revealed', id },
      text: 'ana edited',
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const i = s.revealed.findIndex((c) => c.id === id);
    expect(r.value.revealed[i]).toEqual({ ...s.revealed[i], text: 'ana edited' });
  });

  test('a clarify ping is accepted for a revealed card and changes nothing', () => {
    const ctx = testCtx();
    const { s, card } = clustered(ctx);
    for (const who of [A, B, C]) {
      const r = attempt(s, ctx, as(who), { type: 'clarify/ping', card: card('ana one') });
      expect(r.ok && r.value).toBe(s);
    }
  });

  test('a clarify ping on an unrevealed or unknown card is rejected alike', () => {
    const ctx = testCtx();
    const { s: c } = clustered(ctx);
    const s = play(c, ctx, add(A, 'still face down'));
    const draft = s.drafts[0]!.id as string as CardId;
    const pending = attempt(s, ctx, as(B), { type: 'clarify/ping', card: draft });
    const madeUp = attempt(s, ctx, as(B), { type: 'clarify/ping', card: 'id-9999' as CardId });
    expect(outcome(pending)).toBe('no-such-card');
    expect(pending).toEqual(madeUp);
  });

  test('a theme needs two distinct revealed cards', () => {
    const ctx = testCtx();
    const { s, card } = clustered(ctx);
    const id = card('ana one');
    expect(
      outcome(attempt(s, ctx, as(A), { type: 'theme/create', name: 'n', cards: [id, id] })),
    ).toBe('no-such-card');
  });
});

describe('clustering', () => {
  const themeOf = (s: RetroState, id: CardId) => s.revealed.find((c) => c.id === id)?.theme;

  test('dragging one loose card onto another creates a theme holding both', () => {
    const ctx = testCtx();
    const { s: c, card } = clustered(ctx);
    const s = play(c, ctx, add(C, 'cyd one'), add(C, 'cyd two'), [as(F), { type: 'cards/reveal', force: true }]);
    const id = (text: string) => s.revealed.find((r) => r.text === text)!.id;
    const r = play(s, ctx, [as(B), { type: 'theme/create', name: 'Third', cards: [id('cyd one'), id('cyd two')] }]);
    const third = r.themes.find((t) => t.name === 'Third')!.id;
    expect([themeOf(r, id('cyd one')), themeOf(r, id('cyd two'))]).toEqual([third, third]);
    expect(r.themes.map((t) => t.name)).toEqual(['First', 'Second', 'Third']);
    expect(themeOf(r, card('ana one'))).toBe(themeOf(c, card('ana one')));
  });

  test('assigning moves a card between themes, out to loose, and onto its own theme as a no-op', () => {
    const ctx = testCtx();
    const { s, card, t1, t2 } = clustered(ctx);
    const moved = play(s, ctx, [as(C), { type: 'card/assign', card: card('ana one'), theme: t2 }]);
    expect(themeOf(moved, card('ana one'))).toBe(t2);
    const out = play(s, ctx, [as(C), { type: 'card/assign', card: card('ana one'), theme: null }]);
    expect(themeOf(out, card('ana one'))).toBeNull();
    const same = attempt(s, ctx, as(C), { type: 'card/assign', card: card('ana one'), theme: t1 });
    expect(same.ok && same.value).toEqual(s);
    expect(outcome(attempt(s, ctx, as(C), { type: 'card/assign', card: card('ana one'), theme: 'id-9999' as ThemeId }))).toBe('no-such-theme');
  });

  test('a theme left with no cards is removed, and a one-card theme stays', () => {
    const ctx = testCtx();
    const { s, card, t1, t2 } = clustered(ctx);
    const one = play(s, ctx, [as(A), { type: 'card/assign', card: card('ana one'), theme: null }]);
    expect(one.themes.map((t) => t.id)).toEqual([t1, t2]);
    const none = play(one, ctx, [as(A), { type: 'card/assign', card: card('ben one'), theme: t2 }]);
    expect(none.themes.map((t) => t.id)).toEqual([t2]);
  });

  test('creating a theme from both cards of another theme removes the emptied one', () => {
    const ctx = testCtx();
    const { s, card, t1, t2 } = clustered(ctx);
    const r = play(s, ctx, [as(C), { type: 'theme/create', name: 'Fresh', cards: [card('ana one'), card('ben one')] }]);
    expect(r.themes.map((t) => t.name)).toEqual(['Second', 'Fresh']);
    expect(r.themes.some((t) => t.id === t1)).toBe(false);
    expect(r.themes[0]!.id).toBe(t2);
  });

  test('deleting the last revealed card of a theme removes the theme', () => {
    const ctx = testCtx();
    const { s: c, card, t1 } = clustered(ctx);
    const s = play(c, ctx, [as(F), { type: 'authors/reveal' }], [as(A), { type: 'card/assign', card: card('ana one'), theme: null }]);
    const r = play(s, ctx, [as(B), { type: 'card/delete', card: { kind: 'revealed', id: card('ben one') } }]);
    expect(r.themes.some((t) => t.id === t1)).toBe(false);
  });

  test('rename trims, bounds the name and rejects an unknown theme', () => {
    const ctx = testCtx();
    const { s, t1 } = clustered(ctx);
    const r = play(s, ctx, [as(C), { type: 'theme/rename', theme: t1, name: '  Flow  ' }]);
    expect(r.themes.find((t) => t.id === t1)?.name).toBe('Flow');
    expect(outcome(attempt(s, ctx, as(C), { type: 'theme/rename', theme: t1, name: 'x'.repeat(41) }))).toBe('invalid-text');
    expect(outcome(attempt(s, ctx, as(C), { type: 'theme/rename', theme: 'id-9999' as ThemeId, name: 'x' }))).toBe('no-such-theme');
  });

  test('merge moves every card into the target and removes the source', () => {
    const ctx = testCtx();
    const { s, card, t1, t2 } = clustered(ctx);
    const r = play(s, ctx, [as(C), { type: 'theme/merge', from: t2, into: t1 }]);
    expect(r.themes.map((t) => t.id)).toEqual([t1]);
    for (const text of ['ana one', 'ben one', 'ana two', 'ben two']) expect(themeOf(r, card(text)), text).toBe(t1);
  });

  test('merge rejects the same theme twice and unknown themes', () => {
    const ctx = testCtx();
    const { s, t1 } = clustered(ctx);
    const unknown = 'id-9999' as ThemeId;
    for (const [from, into] of [[t1, t1], [t1, unknown], [unknown, t1]] as const) {
      expect(outcome(attempt(s, ctx, as(C), { type: 'theme/merge', from, into })), `${from} into ${into}`).toBe('no-such-theme');
    }
  });

  test('merge remaps pebbles and discussion and a running topic onto the target', () => {
    const ctx = testCtx();
    const { s: c, t1, t2 } = clustered(ctx);
    let s = play(
      goTo(c, ctx, 'vote'),
      ctx,
      [as(A), { type: 'vote/cast', theme: t1 }],
      [as(A), { type: 'vote/cast', theme: t2 }],
      [as(B), { type: 'vote/cast', theme: t2 }],
      [as(F), { type: 'voting/close' }],
      [as(F), { type: 'topic/start', theme: t1 }],
      [as(F), { type: 'topic/start', theme: t2 }],
    );
    s = goTo(s, ctx, 'cluster');
    const r = play(s, ctx, [as(C), { type: 'theme/merge', from: t2, into: t1 }]);
    expect(r.votes).toEqual({ [A]: [t1, t1], [B]: [t1] });
    expect(r.discussed).toEqual([t1]);
    expect(r.topic).toEqual({ ...s.topic, theme: t1 });
  });

  test('merge joins the topic notes, the target first, and cuts them at the limit between characters', () => {
    const ctx = testCtx();
    const { s: c, t1, t2 } = clustered(ctx);
    const merged = (...notes: (readonly [ThemeId, string])[]) => {
      const s = play(
        goTo(c, ctx, 'vote'),
        ctx,
        [as(F), { type: 'voting/close' }],
        [as(F), { type: 'topic/start', theme: t1 }],
        [as(F), { type: 'topic/start', theme: t2 }],
        ...notes.map(([theme, text]) => [as(F), { type: 'topic/note', theme, text }] as const),
      );
      return play(goTo(s, ctx, 'cluster'), ctx, [as(C), { type: 'theme/merge', from: t2, into: t1 }]).topicNotes;
    };
    expect(merged([t2, 'second'], [t1, 'first'])).toEqual({ [t1]: 'first\nsecond' });
    expect(merged([t2, 'second'])).toEqual({ [t1]: 'second' });
    expect(merged([t1, 'first'])).toEqual({ [t1]: 'first' });
    expect(merged()).toEqual({});
    expect(merged([t1, 'x'.repeat(278)], [t2, '😀😀😀'])).toEqual({ [t1]: `${'x'.repeat(278)}\n😀` });
    expect(merged([t1, 'x'.repeat(279)], [t2, 'y'])).toEqual({ [t1]: 'x'.repeat(279) });
  });

  test('restarting a theme lists it as discussed once', () => {
    const ctx = testCtx();
    const { s: c, t1, t2 } = clustered(ctx);
    const r = play(
      goTo(c, ctx, 'vote'),
      ctx,
      [as(A), { type: 'vote/cast', theme: t1 }],
      [as(B), { type: 'vote/cast', theme: t2 }],
      [as(F), { type: 'voting/close' }],
      [as(F), { type: 'topic/start', theme: t1 }],
      [as(F), { type: 'topic/start', theme: t2 }],
      [as(F), { type: 'topic/start', theme: t1 }],
      [as(F), { type: 'topic/start', theme: t1 }],
    );
    expect(r.discussed).toEqual([t1, t2]);
    expect(r.topic?.theme).toBe(t1);
  });

  test('pruning drops pebbles, discussion, the note and the topic that named the removed theme', () => {
    const ctx = testCtx();
    const { s: c, card, t1, t2 } = clustered(ctx);
    let s = play(
      goTo(c, ctx, 'vote'),
      ctx,
      [as(A), { type: 'vote/cast', theme: t2 }],
      [as(A), { type: 'vote/cast', theme: t1 }],
      [as(A), { type: 'vote/cast', theme: t2 }],
      [as(F), { type: 'voting/close' }],
      [as(F), { type: 'topic/start', theme: t2 }],
      [as(F), { type: 'topic/start', theme: t1 }],
      [as(F), { type: 'topic/note', theme: t1, text: 'goes with its theme' }],
      [as(F), { type: 'topic/note', theme: t2, text: 'stays' }],
    );
    s = goTo(s, ctx, 'cluster');
    const r = play(
      s,
      ctx,
      [as(C), { type: 'card/assign', card: card('ana one'), theme: t2 }],
      [as(C), { type: 'card/assign', card: card('ben one'), theme: t2 }],
    );
    expect(r.themes.map((t) => t.id)).toEqual([t2]);
    expect(r.votes).toEqual({ [A]: [t2, t2] });
    expect(r.discussed).toEqual([t2]);
    expect(r.topicNotes).toEqual({ [t2]: 'stays' });
    expect(r.topic).toBeNull();
  });

  test('two conflicting assigns of one card end in whichever arrived last', () => {
    const ctx = testCtx();
    const { s, card, t1, t2 } = clustered(ctx);
    const id = card('ana one');
    const toT2 = [as(B), { type: 'card/assign', card: id, theme: t2 }] as const;
    const out = [as(C), { type: 'card/assign', card: id, theme: null }] as const;
    expect(themeOf(play(s, ctx, toT2, out), id)).toBeNull();
    expect(themeOf(play(s, ctx, out, toT2), id)).toBe(t2);
    expect(themeOf(s, id)).toBe(t1);
  });
});

describe('voting', () => {
  const voting = () => {
    const ctx = testCtx();
    const { s, t1, t2 } = clustered(ctx);
    return { ctx, s: goTo(s, ctx, 'vote'), t1, t2 };
  };

  test('three pebbles, duplicates allowed, a fourth refused', () => {
    const { ctx, s: v, t1 } = voting();
    const cast = [as(A), { type: 'vote/cast', theme: t1 }] as const;
    const s = play(v, ctx, cast, cast, cast);
    expect(s.votes[A]).toEqual([t1, t1, t1]);
    expect(outcome(attempt(s, ctx, ...cast))).toBe('pebbles-spent');
  });

  test('takeback removes exactly one pebble and frees a slot', () => {
    const { ctx, s: v, t1, t2 } = voting();
    let s = play(
      v,
      ctx,
      [as(A), { type: 'vote/cast', theme: t1 }],
      [as(A), { type: 'vote/cast', theme: t1 }],
      [as(A), { type: 'vote/cast', theme: t2 }],
      [as(A), { type: 'vote/take', theme: t1 }],
    );
    expect(s.votes[A]).toEqual([t1, t2]);
    s = play(s, ctx, [as(A), { type: 'vote/cast', theme: t2 }]);
    expect(s.votes[A]).toEqual([t1, t2, t2]);
    expect(outcome(attempt(v, ctx, as(B), { type: 'vote/take', theme: t1 }))).toBe(
      'no-pebble-there',
    );
  });

  test('pebbles are fixed once voting closes, and topics wait for the close', () => {
    const { ctx, s: v, t1 } = voting();
    let s = play(v, ctx, [as(A), { type: 'vote/cast', theme: t1 }]);
    expect(outcome(attempt(s, ctx, as(F), { type: 'topic/start', theme: t1 }))).toBe('voting-open');
    s = play(s, ctx, [as(F), { type: 'voting/close' }]);
    expect(outcome(attempt(s, ctx, as(A), { type: 'vote/cast', theme: t1 }))).toBe('voting-closed');
    expect(outcome(attempt(s, ctx, as(A), { type: 'vote/take', theme: t1 }))).toBe('voting-closed');
    expect(outcome(attempt(s, ctx, as(F), { type: 'topic/start', theme: t1 }))).toBe('ok');
  });

  test('a topic runs for six minutes, extends and ends into the discussed list', () => {
    const { ctx, s: v, t1, t2 } = voting();
    ctx.now = 50_000;
    let s = play(
      v,
      ctx,
      [as(A), { type: 'vote/cast', theme: t1 }],
      [as(A), { type: 'vote/cast', theme: t2 }],
      [as(F), { type: 'voting/close' }],
      [as(F), { type: 'topic/start', theme: t1 }],
    );
    expect(s.topic).toEqual({ theme: t1, endsAt: 50_000 + 6 * 60_000, durationMs: 6 * 60_000 });
    s = play(s, ctx, [as(F), { type: 'topic/extend', ms: 2 * 60_000 }]);
    expect(s.topic).toEqual({ theme: t1, endsAt: 50_000 + 8 * 60_000, durationMs: 8 * 60_000 });
    s = play(s, ctx, [as(F), { type: 'topic/start', theme: t2 }]);
    expect(s.discussed).toEqual([t1]);
    s = play(s, ctx, [as(F), { type: 'topic/end' }]);
    expect(s.topic).toBeNull();
    expect(s.discussed).toEqual([t1, t2]);
    expect(outcome(attempt(s, ctx, as(F), { type: 'topic/end' }))).toBe('no-topic');
  });

  test('a topic ended, started again and ended again is discussed once', () => {
    const { ctx, s: v, t1 } = voting();
    const s = play(
      v,
      ctx,
      [as(A), { type: 'vote/cast', theme: t1 }],
      [as(F), { type: 'voting/close' }],
      [as(F), { type: 'topic/start', theme: t1 }],
      [as(F), { type: 'topic/end' }],
      [as(F), { type: 'topic/start', theme: t1 }],
      [as(F), { type: 'topic/end' }],
    );
    expect(s.discussed).toEqual([t1]);
  });

  test('a theme with no votes waits for the close, then can be started', () => {
    const { ctx, s: v, t1, t2 } = voting();
    const open = play(v, ctx, [as(A), { type: 'vote/cast', theme: t1 }]);
    const start = [as(F), { type: 'topic/start', theme: t2 }] as const;
    expect(outcome(attempt(open, ctx, ...start))).toBe('voting-open');
    const s = play(open, ctx, [as(F), { type: 'voting/close' }], start);
    expect(s.topic?.theme).toBe(t2);
  });

  test('when a tie forces a pick, the facilitator can start more tied themes than there are slots', () => {
    const { ctx, s: v } = voting();
    const x = ['x1', 'x2', 'x3', 'x4', 'x5', 'x6'] as ThemeId[];
    const [x1, x2, x3, x4, x5, x6] = x as [ThemeId, ThemeId, ThemeId, ThemeId, ThemeId, ThemeId];
    const cast = (who: PlayerId, theme: ThemeId) => [as(who), { type: 'vote/cast', theme }] as const;
    const s = play(
      { ...v, themes: x.map((id) => ({ id, name: id })) },
      ctx,
      cast(A, x1), cast(A, x1), cast(A, x1),
      cast(B, x2), cast(B, x2), cast(B, x3),
      cast(C, x4), cast(C, x5), cast(C, x6),
      [as(F), { type: 'voting/close' }],
      [as(F), { type: 'topic/start', theme: x1 }],
      [as(F), { type: 'topic/start', theme: x2 }],
      [as(F), { type: 'topic/start', theme: x5 }],
      [as(F), { type: 'topic/start', theme: x3 }],
      [as(F), { type: 'topic/end' }],
      [as(F), { type: 'topic/start', theme: x4 }],
    );
    expect(s.discussed).toEqual([x1, x2, x5, x3]);
    expect(s.topic?.theme).toBe(x4);
  });
});

describe('topic notes', () => {
  /** Vote phase, voting closed, t1 running and t2 never discussed. */
  const discussing = () => {
    const ctx = testCtx();
    const { s: c, t1, t2 } = clustered(ctx);
    const s = play(goTo(c, ctx, 'vote'), ctx, [as(F), { type: 'voting/close' }], [as(F), { type: 'topic/start', theme: t1 }]);
    const note = (theme: ThemeId, text: string) => [as(F), { type: 'topic/note', theme, text }] as const;
    return { ctx, s, t1, t2, note };
  };

  test('the facilitator writes the running topic, trimmed, replaces it, and an empty text deletes it', () => {
    const { ctx, s, t1, note } = discussing();
    const first = play(s, ctx, note(t1, '  Split the job\nand time it \n'));
    expect(first.topicNotes).toEqual({ [t1]: 'Split the job\nand time it' });
    expect(play(first, ctx, note(t1, 'Try it for a week')).topicNotes).toEqual({ [t1]: 'Try it for a week' });
    expect(play(first, ctx, note(t1, ' \n ')).topicNotes).toEqual({});
    expect(play(s, ctx, note(t1, '')).topicNotes).toEqual({});
  });

  test('nobody else can write one', () => {
    const { ctx, s, t1 } = discussing();
    expect(outcome(attempt(s, ctx, as(A), { type: 'topic/note', theme: t1, text: 'mine' }))).toBe('not-facilitator');
  });

  test('it holds 280 characters, counted as people count them', () => {
    const { ctx, s, t1, note } = discussing();
    expect(play(s, ctx, note(t1, '😀'.repeat(280))).topicNotes[t1]).toBe('😀'.repeat(280));
    expect(outcome(attempt(s, ctx, ...note(t1, 'x'.repeat(281))))).toBe('invalid-text');
  });

  test('a theme never discussed is refused, and so is one that does not exist', () => {
    const { ctx, s, t2, note } = discussing();
    expect(outcome(attempt(s, ctx, ...note(t2, 'early')))).toBe('no-topic');
    expect(outcome(attempt(s, ctx, ...note('id-9999' as ThemeId, 'x')))).toBe('no-topic');
  });

  test('it outlives its topic, can still be changed then, and stays through back, return and finish', () => {
    const { ctx, s, t1, note } = discussing();
    let r = play(s, ctx, note(t1, 'during'), [as(F), { type: 'topic/end' }]);
    expect(r.topicNotes).toEqual({ [t1]: 'during' });
    r = play(r, ctx, note(t1, 'after'), [as(F), { type: 'phase/back' }]);
    expect(r.topicNotes).toEqual({ [t1]: 'after' });
    r = goTo(r, ctx, 'done');
    expect(r.topicNotes).toEqual({ [t1]: 'after' });
  });
});

describe('raise hand', () => {
  /** Vote phase, voting closed, with a topic running. */
  const discussing = () => {
    const ctx = testCtx();
    const { s: c, t1, t2 } = clustered(ctx);
    const s = play(
      goTo(c, ctx, 'vote'),
      ctx,
      [as(A), { type: 'vote/cast', theme: t1 }],
      [as(A), { type: 'vote/cast', theme: t2 }],
      [as(F), { type: 'voting/close' }],
      [as(F), { type: 'topic/start', theme: t1 }],
    );
    return { ctx, s, t1, t2 };
  };
  const raise = (who: PlayerId) => [as(who), { type: 'hand/raise' }] as const;
  const lower = (who: PlayerId, player: PlayerId) => [as(who), { type: 'hand/lower', player }] as const;

  test('hands queue in the order raised, and a repeat raise changes nothing', () => {
    const { ctx, s: d } = discussing();
    const s = play(d, ctx, raise(B), raise(C), raise(A));
    expect(s.hands).toEqual([B, C, A]);
    const again = attempt(s, ctx, ...raise(B));
    expect(again.ok && again.value).toBe(s);
  });

  test('the raise names nobody: it is always the sender who goes in the queue', () => {
    const { ctx, s: d } = discussing();
    // A client cannot smuggle a player field through the type, and the rule never reads one.
    const sneaky = { type: 'hand/raise', player: C } as unknown as RetroEvent;
    expect(play(d, ctx, [as(B), sneaky]).hands).toEqual([B]);
  });

  test('a player lowers their own hand; the rest keep their places', () => {
    const { ctx, s: d } = discussing();
    const s = play(d, ctx, raise(B), raise(C), raise(A), lower(C, C));
    expect(s.hands).toEqual([B, A]);
  });

  test('the facilitator lowers anyone, and lowering a hand that is down changes nothing', () => {
    const { ctx, s: d } = discussing();
    const s = play(d, ctx, raise(B), raise(C), lower(F, C));
    expect(s.hands).toEqual([B]);
    const again = attempt(s, ctx, ...lower(F, C));
    expect(again.ok && again.value).toBe(s);
  });

  test('the room clears every hand at once, and only the room may', () => {
    const { ctx, s: d } = discussing();
    const s = play(d, ctx, raise(B), raise(C), [ROOM, { type: 'hands/clear' }]);
    expect(s.hands).toEqual([]);
    const empty = attempt(s, ctx, ROOM, { type: 'hands/clear' });
    expect(empty.ok && empty.value).toBe(s);
    expect(outcome(attempt(play(d, ctx, raise(B)), ctx, as(F), { type: 'hands/clear' } as unknown as RetroEvent))).toBe('wrong-actor');
  });

  test("a player cannot lower someone else's hand", () => {
    const { ctx, s: d } = discussing();
    const s = play(d, ctx, raise(B), raise(C));
    expect(outcome(attempt(s, ctx, ...lower(B, C)))).toBe('not-facilitator');
    expect(s.hands).toEqual([B, C]);
  });

  test('leaving lowers the hand, and coming back does not raise it again', () => {
    const { ctx, s: d } = discussing();
    let s = play(d, ctx, raise(B), raise(C), [ROOM, { type: 'player/presence', player: B, present: false }]);
    expect(s.hands).toEqual([C]);
    s = play(s, ctx, [ROOM, { type: 'player/presence', player: B, present: true }]);
    expect(s.hands).toEqual([C]);
  });

  test('removal lowers the hand', () => {
    const { ctx, s: d } = discussing();
    const s = play(d, ctx, raise(B), raise(C), [as(F), { type: 'player/remove', player: B }]);
    expect(s.hands).toEqual([C]);
  });

  test('a raise outside the vote is refused with wrong-phase, and in the vote with no topic running with no-topic', () => {
    const ctx = testCtx();
    for (const phase of PHASES) {
      if (phase === 'vote') continue;
      const s = goTo(room(ctx), ctx, phase);
      expect(attempt(s, ctx, ...raise(A))).toEqual({ ok: false, error: { code: 'wrong-phase', opensIn: ['vote'] } });
    }
    const { s: c } = clustered(ctx);
    const open = goTo(c, ctx, 'vote');
    expect(outcome(attempt(open, ctx, ...raise(A)))).toBe('no-topic');
    const closed = play(open, ctx, [as(F), { type: 'voting/close' }]);
    expect(outcome(attempt(closed, ctx, ...raise(A)))).toBe('no-topic');
  });

  test('the queue clears whenever its topic ends: topic/end, the next topic, and the phase leaving the vote', () => {
    const { ctx, s: d, t2 } = discussing();
    const up = play(d, ctx, raise(B), raise(C));
    expect(play(up, ctx, [as(F), { type: 'topic/end' }]).hands).toEqual([]);
    expect(play(up, ctx, [as(F), { type: 'topic/start', theme: t2 }]).hands).toEqual([]);
    expect(play(up, ctx, [as(F), { type: 'phase/advance' }]).hands).toEqual([]);
    expect(play(up, ctx, [as(F), { type: 'phase/back' }]).hands).toEqual([]);
    // retro/finish ends the topic too, but none can run in actions: leaving the vote already cleared it.
    const finished = goTo(play(up, ctx, [as(F), { type: 'phase/advance' }]), ctx, 'done');
    expect(finished.hands).toEqual([]);
  });
});

describe('actions and previous actions', () => {
  const inActions = () => {
    const ctx = testCtx();
    const s = play(goTo(room(ctx), ctx, 'actions'), ctx, [
      as(A),
      { type: 'action/draft', outcome: 'fix the build' },
    ]);
    return { ctx, s, id: s.actions[0]!.id };
  };

  test('an action needs only its outcome: planted as it is added, it is the team\u2019s and due next retro', () => {
    const ctx = testCtx();
    const s = play(goTo(room(ctx), ctx, 'actions'), ctx, [as(A), { type: 'action/draft', outcome: ' fix the build ', plant: true }]);
    expect(s.actions).toMatchObject([
      { stage: 'planted', outcome: 'fix the build', owner: { kind: 'team' }, due: { kind: 'next-retro' }, progress: 'not started' },
    ]);
  });

  test('a draft plants with only an outcome, and its owner may have left since', () => {
    const { ctx, s: d, id } = inActions();
    expect(play(d, ctx, [as(A), { type: 'action/plant', id }]).actions[0]).toMatchObject({ stage: 'planted', owner: { kind: 'team' }, due: { kind: 'next-retro' } });
    const s = play(d, ctx, [as(A), { type: 'action/edit', id, patch: { owner: ownedBy(B), due: dueOn('2026-10-20') } }]);
    const removed = play(s, ctx, [as(F), { type: 'player/remove', player: B }], [as(A), { type: 'action/plant', id }]);
    expect(removed.actions[0]).toMatchObject({ stage: 'planted', owner: ownedBy(B), due: dueOn('2026-10-20') });
  });

  test('an empty outcome never plants, and a planted flag cannot lose its outcome', () => {
    const { ctx, s, id } = inActions();
    expect(outcome(attempt(s, ctx, as(A), { type: 'action/draft', outcome: ' ', plant: true }))).toBe('invalid-text');
    const blank = play(s, ctx, [as(A), { type: 'action/edit', id, patch: { outcome: ' ' } }]);
    expect(outcome(attempt(blank, ctx, as(A), { type: 'action/plant', id }))).toBe('invalid-text');
    const planted = play(s, ctx, [as(A), { type: 'action/plant', id }]);
    expect(outcome(attempt(planted, ctx, as(A), { type: 'action/edit', id, patch: { outcome: ' ' } }))).toBe('invalid-text');
  });

  test.each(['draft', 'edit a draft', 'edit a flag'] as const)('%s takes each owner and due, and refuses a bad one', (how) => {
    const { ctx, s: d, id } = inActions();
    const base = how === 'edit a flag' ? play(d, ctx, [as(A), { type: 'action/plant', id }]) : d;
    const away = play(base, ctx, [ROOM, { type: 'player/presence', player: C, present: false }]);
    const set = (patch: Pick<ActionPatch, 'owner' | 'due'>) =>
      attempt(away, ctx, as(A), how === 'draft' ? { type: 'action/draft', outcome: 'x', ...patch } : { type: 'action/edit', id, patch });
    const last = (patch: Pick<ActionPatch, 'owner' | 'due'>) => {
      const r = set(patch);
      if (!r.ok) throw new Error(r.error.code);
      return r.value.actions.at(-1);
    };
    for (const owner of [{ kind: 'team' }, { kind: 'none' }, ownedBy(B), { kind: 'outside', name: 'Sam' }] as const) expect(last({ owner })).toMatchObject({ owner });
    for (const due of [{ kind: 'next-retro' }, { kind: 'none' }, dueOn('2026-10-20')] as const) expect(last({ due })).toMatchObject({ due });
    expect(last({ owner: { kind: 'outside', name: ' Sam ' } })).toMatchObject({ owner: { kind: 'outside', name: 'Sam' } });
    // Someone who types the team's name as an outsider means the team.
    expect(last({ owner: { kind: 'outside', name: 'The Team' } })).toMatchObject({ owner: { kind: 'team' } });

    expect(outcome(set({ owner: { kind: 'outside', name: '  ' } }))).toBe('invalid-text');
    expect(outcome(set({ owner: { kind: 'outside', name: 'x'.repeat(281) } }))).toBe('invalid-text');
    expect(outcome(set({ owner: ownedBy('nobody' as PlayerId) }))).toBe('no-such-player');
    expect(outcome(set({ owner: ownedBy(C) }))).toBe('owner-not-present');
    expect(outcome(set({ due: dueOn('Friday') }))).toBe('invalid-date');
  });

  test.each([
    ['stepped away', [ROOM, { type: 'player/presence', player: B, present: false }]],
    ['was removed', [as(F), { type: 'player/remove', player: B }]],
  ] as const)('a flag whose owner %s still takes edits that leave the owner alone', (_, leave) => {
    const { ctx, s: d, id } = inActions();
    const s = play(d, ctx, [as(A), { type: 'action/edit', id, patch: { owner: ownedBy(B) } }], [as(A), { type: 'action/plant', id }], leave);
    const edit = (patch: ActionPatch) => attempt(s, ctx, as(A), { type: 'action/edit', id, patch });
    for (const patch of [{ link: 'https://example.com' }, { progress: 'in progress' }, { outcome: 'fix it' }, { link: 'x', owner: ownedBy(B) }] as const) {
      const r = edit(patch);
      expect(r.ok && r.value.actions[0]).toMatchObject({ ...patch, owner: ownedBy(B) });
    }
    expect(outcome(edit({ owner: ownedBy(C) }))).toBe('ok');
  });

  test('planting can set the status in the same event', () => {
    const { ctx, s: d, id } = inActions();
    const s = play(d, ctx, [as(A), { type: 'action/edit', id, patch: { owner: ownedBy(B), due: dueOn('2026-10-20') } }]);
    const started = play(s, ctx, [as(A), { type: 'action/plant', id, progress: 'in progress' }]);
    expect(started.actions[0]).toMatchObject({ stage: 'planted', progress: 'in progress' });
    const plain = play(s, ctx, [as(A), { type: 'action/plant', id }]);
    expect(plain.actions[0]).toMatchObject({ stage: 'planted', progress: 'not started' });
  });

  test('marking a previous action carried twice yields one draft; done removes it', () => {
    const ctx = testCtx();
    let s = play(room(ctx), ctx, [
      as(F),
      {
        type: 'previous/set',
        items: [{ text: 'write the runbook', ownerHint: 'Ben', due: 'soon' }],
      },
    ]);
    s = goTo(s, ctx, 'review');
    const id = s.previous[0]!.id;
    const carry = [as(A), { type: 'previous/mark', id, status: { kind: 'carried' } }] as const;
    s = play(s, ctx, carry, carry);
    expect(s.actions).toHaveLength(1);
    expect(s.actions[0]).toMatchObject({
      stage: 'draft',
      outcome: 'write the runbook',
      owner: ownedBy(B),
      due: { kind: 'next-retro' },
      dueHint: 'soon',
      from: id,
    });
    s = play(s, ctx, [as(A), { type: 'previous/mark', id, status: { kind: 'rescoped', outcome: 'half of it', ownerHint: 'Ana', due: null } }]);
    expect(s.actions).toHaveLength(1);
    expect(s.actions[0]).toMatchObject({ outcome: 'half of it', owner: ownedBy(A), due: { kind: 'next-retro' }, dueHint: '', from: id });
    s = play(s, ctx, [as(A), { type: 'previous/mark', id, status: { kind: 'done' } }]);
    expect(s.actions).toEqual([]);
    expect(s.previous[0]?.status).toEqual({ kind: 'done' });
  });

  const inReview = (...items: { text: string; ownerHint: string; due: string }[]) => {
    const ctx = testCtx();
    const s = goTo(play(room(ctx), ctx, [as(F), { type: 'previous/set', items }]), ctx, 'review');
    return { ctx, s, ids: s.previous.map((p) => p.id) };
  };

  test('previous/set accepts twelve items and rejects a thirteenth', () => {
    const ctx = testCtx();
    const items = (n: number) => Array.from({ length: n }, (_, i) => ({ text: `a${i}`, ownerHint: '', due: '' }));
    const s = room(ctx);
    expect(outcome(attempt(s, ctx, as(F), { type: 'previous/set', items: items(12) }))).toBe('ok');
    expect(outcome(attempt(s, ctx, as(F), { type: 'previous/set', items: items(13) }))).toBe(
      'too-many-previous',
    );
  });

  test('a rescoped mark hands its wording, owner and date to the draft', () => {
    const { ctx, s, ids } = inReview({ text: 'write the runbook', ownerHint: 'Ben', due: '' });
    const id = ids[0]!;
    const out = play(s, ctx, [
      as(A),
      { type: 'previous/mark', id, status: { kind: 'rescoped', outcome: 'draft one page', ownerHint: 'Cyd', due: '2026-11-02' } },
    ]);
    expect(out.actions).toEqual([
      expect.objectContaining({
        stage: 'draft',
        from: id,
        outcome: 'draft one page',
        owner: ownedBy(C),
        due: dueOn('2026-11-02'),
      }),
    ]);
    expect(out.previous[0]?.status).toEqual({
      kind: 'rescoped',
      outcome: 'draft one page',
      ownerHint: 'Cyd',
      due: '2026-11-02',
    });
    const bad = attempt(s, ctx, as(A), {
      type: 'previous/mark',
      id,
      status: { kind: 'rescoped', outcome: 'x', ownerHint: '', due: 'next week' },
    });
    expect(outcome(bad)).toBe('invalid-date');
  });

  test('a carried mark reads last retro\u2019s owner and due, our own export\u2019s words included', () => {
    const { ctx, s, ids } = inReview(
      { text: 'dated', ownerHint: 'Ben', due: '2026-10-30' },
      { text: 'loose', ownerHint: '', due: 'Friday' },
      { text: 'ours', ownerHint: 'The team', due: 'Next retro' },
      { text: 'bare', ownerHint: '', due: '' },
    );
    const out = play(s, ctx, ...ids.map((id) => [as(A), { type: 'previous/mark', id, status: { kind: 'carried' } }] as const));
    const team = { kind: 'team' };
    const next = { kind: 'next-retro' };
    expect(out.actions.map((a) => [a.from, a.outcome, a.owner, a.due, a.dueHint])).toEqual([
      [ids[0], 'dated', ownedBy(B), dueOn('2026-10-30'), ''],
      [ids[1], 'loose', team, next, 'Friday'],
      [ids[2], 'ours', team, next, ''],
      [ids[3], 'bare', team, next, ''],
    ]);
  });

  test('previous/set replaces the list and rejects a blank item', () => {
    const ctx = testCtx();
    const s = play(room(ctx), ctx, [
      as(F),
      { type: 'previous/set', items: [{ text: 'one', ownerHint: '', due: '' }] },
    ]);
    const again = play(s, ctx, [
      as(F),
      { type: 'previous/set', items: [{ text: 'two', ownerHint: '', due: '' }] },
    ]);
    expect(again.previous.map((p) => p.text)).toEqual(['two']);
    expect(
      outcome(
        attempt(s, ctx, as(F), {
          type: 'previous/set',
          items: [{ text: '  ', ownerHint: '', due: '' }],
        }),
      ),
    ).toBe('invalid-text');
  });

  test('the next facilitator is set by the facilitator and cleared by removal', () => {
    const ctx = testCtx();
    let s = goTo(room(ctx), ctx, 'actions');
    expect(outcome(attempt(s, ctx, as(F), { type: 'next/set', player: F }))).toBe('self-target');
    s = play(s, ctx, [as(F), { type: 'next/set', player: B }]);
    expect(s.nextFacilitator).toBe(B);
    s = play(s, ctx, [as(F), { type: 'player/remove', player: B }]);
    expect(s.nextFacilitator).toBeNull();
  });
});

describe('next facilitator compass', () => {
  /** The actions phase with a scripted RNG: each spin reads the next value. */
  const spinning = (values: readonly number[]) => {
    const base = testCtx();
    const queue = [...values];
    const ctx = { ...base, random: () => queue.shift() ?? 0 };
    return { ctx, s: goTo(room(ctx), ctx, 'actions') };
  };
  const spin = { type: 'next/spin' } as const;

  test('maps random values uniformly onto present players other than the facilitator', () => {
    const { ctx, s } = spinning([0, 0.33, 0.34, 0.66, 0.67, 0.999]);
    const picks = Array.from({ length: 6 }, () => play(s, ctx, [as(F), spin]).nextFacilitator);
    expect(picks).toEqual([A, A, B, B, C, C]);
  });

  test('skips away and removed players', () => {
    const { ctx, s: start } = spinning([0, 0.5, 0.999]);
    const s = play(
      start,
      ctx,
      [ROOM, { type: 'player/presence', player: A, present: false }],
      [as(F), { type: 'player/remove', player: B }],
    );
    const picks = Array.from({ length: 3 }, () => play(s, ctx, [as(F), spin]).nextFacilitator);
    expect(picks).toEqual([C, C, C]);
  });

  test('rejects when the facilitator is the only one present', () => {
    const { ctx, s: start } = spinning([0.5]);
    const s = play(
      start,
      ctx,
      ...[A, B, C].map((p) => [ROOM, { type: 'player/presence', player: p, present: false }] as const),
    );
    expect(outcome(attempt(s, ctx, as(F), spin))).toBe('nobody-to-pick');
  });

  test('only the facilitator spins, and only at the summit', () => {
    const { ctx, s } = spinning([0.5]);
    expect(outcome(attempt(s, ctx, as(A), spin))).toBe('not-facilitator');
    const r = attempt(goTo(s, ctx, 'vote'), ctx, as(F), spin);
    expect(r.ok ? null : r.error).toEqual({ code: 'wrong-phase', opensIn: ['actions'] });
  });
});

describe('people', () => {
  test('handover moves the role to a present player', () => {
    const ctx = testCtx();
    const s = play(room(ctx), ctx, [as(F), { type: 'facilitator/handover', to: A }]);
    expect(s.facilitator).toBe(A);
    expect(outcome(attempt(s, ctx, as(F), SAMPLE['phase/advance']))).toBe('not-facilitator');
    expect(outcome(attempt(s, ctx, as(A), SAMPLE['phase/advance']))).toBe('ok');
  });

  test('the room caps at sixteen, colours are unique, and a removed player cannot rejoin', () => {
    const ctx = testCtx();
    const hex = (i: number) => `#0000${i.toString(16).padStart(2, '0')}`;
    let s = initialState();
    for (let i = 0; i < 16; i++) {
      s = play(s, ctx, [
        ROOM,
        { type: 'player/join', player: `p${i}` as PlayerId, name: `P${i}`, initials: 'PP', colour: hex(i) },
      ]);
    }
    const join = (id: string, colour: string) =>
      attempt(s, ctx, ROOM, { type: 'player/join', player: id as PlayerId, name: 'X', initials: 'XX', colour });
    expect(outcome(join('p16', hex(16)))).toBe('room-full');
    expect(outcome(join('p0', hex(0)))).toBe('ok');
    s = play(s, ctx, [ROOM, { type: 'facilitator/claim', player: 'p0' as PlayerId }], [
      as('p0' as PlayerId),
      { type: 'player/remove', player: 'p1' as PlayerId },
    ]);
    expect(outcome(join('p1', hex(1)))).toBe('removed');
    expect(outcome(join('p16', hex(2)))).toBe('colour-taken');
    // A removed player's colour stays reserved: a reused colour would misattribute their plates.
    expect(outcome(join('p16', hex(1)))).toBe('colour-taken');
    expect(outcome(join('p16', hex(16)))).toBe('ok');
  });

  test('join parses initials and colour, and allows duplicate initials', () => {
    const ctx = testCtx();
    const s = room(ctx);
    const join = (initials: string, colour = '#bde0fe') =>
      attempt(s, ctx, ROOM, { type: 'player/join', player: 'p-new' as PlayerId, name: 'New', initials, colour });
    for (const bad of ['', 'J', 'JOHN', 'J!', 'J M']) expect(outcome(join(bad)), bad).toBe('invalid-text');
    expect(outcome(join('JM', 'blue'))).toBe('invalid-text');
    expect(outcome(join('JM', '#BDE0F'))).toBe('invalid-text');
    const ok = join(' jm ');
    const joined = ok.ok ? ok.value.players.at(-1) : undefined;
    expect(joined).toMatchObject({ initials: 'JM', colour: '#BDE0FE' });
    expect(outcome(join('an'))).toBe('ok');
    expect(outcome(join('É7'))).toBe('ok');
  });

  test('removal keeps the removed player cards, moods and votes', () => {
    const ctx = testCtx();
    const { s: c, t1 } = clustered(ctx);
    let s = play(goTo(c, ctx, 'vote'), ctx, [as(B), { type: 'vote/cast', theme: t1 }]);
    s = play(s, ctx, [as(F), { type: 'player/remove', player: B }]);
    expect(s.votes[B]).toEqual([t1]);
    expect(Object.values(s.authorship).filter((p) => p === B)).toHaveLength(2);
  });
});

describe('reveal authors', () => {
  const revealed = () => {
    const ctx = testCtx();
    const s = play(goTo(room(ctx), ctx, 'gather'), ctx, add(A, 'a'), [as(F), { type: 'cards/reveal', force: true }]);
    return { ctx, s };
  };

  test('is rejected before the first batch and from anyone but the facilitator', () => {
    const ctx = testCtx();
    const g = goTo(room(ctx), ctx, 'gather');
    expect(outcome(attempt(g, ctx, as(F), { type: 'authors/reveal' }))).toBe('no-batch-yet');
    const { s } = revealed();
    expect(outcome(attempt(s, ctx, as(A), { type: 'authors/reveal' }))).toBe('not-facilitator');
  });

  test('sets the latch in any phase, and a second call returns the same state', () => {
    const { ctx, s: r } = revealed();
    const s = play(goTo(r, ctx, 'vote'), ctx, [as(F), { type: 'authors/reveal' }]);
    expect(s.authorsRevealed).toBe(true);
    const again = attempt(s, ctx, as(F), { type: 'authors/reveal' });
    expect(again.ok && again.value).toBe(s);
  });
});

describe('purity', () => {
  test('reduce never mutates its input and is deterministic for equal ctx values', () => {
    const run = () => {
      const ctx = testCtx(4);
      const s = deepFreeze(
        play(goTo(room(ctx), ctx, 'gather'), ctx, add(A, 'a'), add(B, 'b'), add(C, 'c')),
      );
      const r = reduce(s, { type: 'cards/reveal', force: false }, as(F), ctx);
      return r;
    };
    expect(run).not.toThrow();
    expect(run()).toEqual(run());
  });

  test('every state the fixtures reach is plain JSON', () => {
    const ctx = testCtx();
    const { s: c, t1 } = clustered(ctx);
    const s = play(
      goTo(c, ctx, 'vote'),
      ctx,
      [as(A), { type: 'vote/cast', theme: t1 }],
    );
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
});

describe('crystal', () => {
  const place = (card: CardId) => ({ type: 'crystal/place', card }) as const;

  test('any player places a revealed card, and the last placement wins', () => {
    const ctx = testCtx();
    const { s, card } = clustered(ctx);
    const first = play(s, ctx, [as(C), place(card('ana one'))]);
    expect(first.crystal).toBe(card('ana one'));
    const second = play(first, ctx, [as(A), place(card('ben two'))]);
    expect(second.crystal).toBe(card('ben two'));
    expect(play(second, ctx, [as(B), place(card('ben two'))]).crystal).toBe(card('ben two'));
  });

  test('a draft id and an unknown id are rejected alike and change nothing', () => {
    const ctx = testCtx();
    const { s: c, card } = clustered(ctx);
    const s = play(c, ctx, add(A, 'still face down'), [as(B), place(card('ana one'))]);
    const draft = s.drafts[0]!.id as string as CardId;
    const pending = attempt(s, ctx, as(A), place(draft));
    const madeUp = attempt(s, ctx, as(A), place('id-9999' as CardId));
    expect(outcome(pending)).toBe('no-such-card');
    expect(pending).toEqual(madeUp);
    expect(s.crystal).toBe(card('ana one'));
  });

  test('clear empties the crystal, and clearing an empty crystal is accepted', () => {
    const ctx = testCtx();
    const { s, card } = clustered(ctx);
    const placed = play(s, ctx, [as(A), place(card('ana one'))]);
    const cleared = play(placed, ctx, [as(B), { type: 'crystal/clear' }]);
    expect(cleared.crystal).toBeNull();
    expect(play(cleared, ctx, [as(B), { type: 'crystal/clear' }]).crystal).toBeNull();
  });

  test('placing works in every open phase once a card is revealed', () => {
    const ctx = testCtx();
    const { s, card } = clustered(ctx);
    for (const phase of OPEN_PHASES) {
      expect(play(goTo(s, ctx, phase), ctx, [as(C), place(card('ana one'))]).crystal).toBe(card('ana one'));
    }
  });

  test('deleting the projected card empties the crystal; deleting another card does not', () => {
    const ctx = testCtx();
    const { s, card } = clustered(ctx);
    const placed = play(s, ctx, [as(F), { type: 'authors/reveal' }], [as(B), place(card('ana one'))]);
    const other = play(placed, ctx, [as(A), { type: 'card/delete', card: { kind: 'revealed', id: card('ana two') } }]);
    expect(other.crystal).toBe(card('ana one'));
    const gone = play(other, ctx, [as(A), { type: 'card/delete', card: { kind: 'revealed', id: card('ana one') } }]);
    expect(gone.crystal).toBeNull();
  });
});
