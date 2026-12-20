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
} from './testkit';
import {
  OPEN_PHASES,
  PHASES,
  type CardId,
  type DraftId,
  type PlayerEventType,
  type PlayerId,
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
        'phase/back',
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
      'previous/set': 'context review',
      'rules/set': 'context review gather cluster',
      'previous/mark': 'review',
      'vote/cast': 'vote',
      'vote/take': 'vote',
      'voting/close': 'vote',
      'topic/start': 'vote',
      'topic/extend': 'vote',
      'topic/end': 'vote',
      'action/draft': 'actions',
      'action/edit': 'actions',
      'action/plant': 'actions',
      'action/remove': 'actions',
      'next/set': 'actions',
      'next/spin': 'actions',
      'retro/finish': 'actions',
      'room/close': PHASES.join(' '),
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

  test('a phase change resets the timer to that phase default, idle', () => {
    const ctx = testCtx();
    const s = goTo(room(ctx), ctx, 'vote');
    expect(s.timer).toEqual({ kind: 'idle', durationMs: 20 * 60_000 });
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

  test('merge remaps pebbles and discussion onto the target (the topic ended with the vote phase)', () => {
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
    expect(r.topic).toBeNull();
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

  test('pruning drops pebbles, discussion and the topic that named the removed theme', () => {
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

  test('a theme off the agenda cannot be started', () => {
    const { ctx, s: v, t1, t2 } = voting();
    const s = play(v, ctx, [as(A), { type: 'vote/cast', theme: t1 }], [as(F), { type: 'voting/close' }]);
    expect(outcome(attempt(s, ctx, as(F), { type: 'topic/start', theme: t2 }))).toBe('not-on-agenda');
    expect(outcome(attempt(s, ctx, as(F), { type: 'topic/start', theme: t1 }))).toBe('ok');
  });

  test('when a tie forces a pick, the facilitator starts exactly the free slots of tied themes', () => {
    const { ctx, s: v } = voting();
    const x = ['x1', 'x2', 'x3', 'x4', 'x5', 'x6'] as ThemeId[];
    const [x1, x2, x3, x4, x5, x6] = x as [ThemeId, ThemeId, ThemeId, ThemeId, ThemeId, ThemeId];
    const cast = (who: PlayerId, theme: ThemeId) => [as(who), { type: 'vote/cast', theme }] as const;
    let s = play(
      { ...v, themes: x.map((id) => ({ id, name: id })) },
      ctx,
      cast(A, x1), cast(A, x1), cast(A, x1),
      cast(B, x2), cast(B, x2), cast(B, x3),
      cast(C, x4), cast(C, x5), cast(C, x6),
      [as(F), { type: 'voting/close' }],
      [as(F), { type: 'topic/start', theme: x1 }],
      [as(F), { type: 'topic/start', theme: x2 }],
      [as(F), { type: 'topic/start', theme: x5 }],
    );
    expect(outcome(attempt(s, ctx, as(F), { type: 'topic/start', theme: x3 }))).toBe('not-on-agenda');
    s = play(s, ctx, [as(F), { type: 'topic/end' }]);
    expect(outcome(attempt(s, ctx, as(F), { type: 'topic/start', theme: x4 }))).toBe('not-on-agenda');
    expect(outcome(attempt(s, ctx, as(F), { type: 'topic/start', theme: x5 }))).toBe('ok');
    expect(outcome(attempt(s, ctx, as(F), { type: 'topic/start', theme: x1 }))).toBe('ok');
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

  test('planting lists exactly the missing fields', () => {
    const ctx = testCtx();
    const s = play(goTo(room(ctx), ctx, 'actions'), ctx, [as(A), { type: 'action/draft', outcome: ' ' }]);
    const r = attempt(s, ctx, as(A), { type: 'action/plant', id: s.actions[0]!.id });
    expect(r.ok ? null : r.error).toEqual({
      code: 'not-plantable',
      missing: ['outcome', 'owner', 'due'],
    });
    const { ctx: c2, s: s2, id } = inActions();
    const half = play(s2, c2, [as(A), { type: 'action/edit', id, patch: { owner: B } }]);
    const r2 = attempt(half, c2, as(A), { type: 'action/plant', id });
    expect(r2.ok ? null : r2.error).toEqual({ code: 'not-plantable', missing: ['due'] });
  });

  test('planting needs an owner who is present', () => {
    const { ctx, s: d, id } = inActions();
    const s = play(d, ctx, [as(A), { type: 'action/edit', id, patch: { owner: B, due: '2026-10-20' } }]);
    const away = play(s, ctx, [ROOM, { type: 'player/presence', player: B, present: false }]);
    expect(outcome(attempt(away, ctx, as(A), { type: 'action/plant', id }))).toBe('owner-not-present');
    const removed = play(s, ctx, [as(F), { type: 'player/remove', player: B }]);
    expect(outcome(attempt(removed, ctx, as(A), { type: 'action/plant', id }))).toBe(
      'owner-not-present',
    );
    const planted = play(s, ctx, [as(A), { type: 'action/plant', id }]);
    expect(planted.actions[0]).toMatchObject({
      stage: 'planted',
      owner: B,
      due: '2026-10-20',
      progress: 'not started',
    });
  });

  test('planting can set the status in the same event', () => {
    const { ctx, s: d, id } = inActions();
    const s = play(d, ctx, [as(A), { type: 'action/edit', id, patch: { owner: B, due: '2026-10-20' } }]);
    const started = play(s, ctx, [as(A), { type: 'action/plant', id, progress: 'in progress' }]);
    expect(started.actions[0]).toMatchObject({ stage: 'planted', progress: 'in progress' });
    const plain = play(s, ctx, [as(A), { type: 'action/plant', id }]);
    expect(plain.actions[0]).toMatchObject({ stage: 'planted', progress: 'not started' });
  });

  test('a planted action cannot lose its owner or date', () => {
    const { ctx, s: d, id } = inActions();
    const s = play(
      d,
      ctx,
      [as(A), { type: 'action/edit', id, patch: { owner: B, due: '2026-10-20' } }],
      [as(A), { type: 'action/plant', id }],
    );
    const cleared = attempt(s, ctx, as(A), { type: 'action/edit', id, patch: { owner: null } });
    expect(cleared.ok ? null : cleared.error).toEqual({ code: 'not-plantable', missing: ['owner'] });
    const blank = attempt(s, ctx, as(A), { type: 'action/edit', id, patch: { outcome: ' ' } });
    expect(blank.ok ? null : blank.error).toEqual({ code: 'not-plantable', missing: ['outcome'] });
    expect(outcome(attempt(s, ctx, as(A), { type: 'action/edit', id, patch: { due: null } }))).toBe(
      'not-plantable',
    );
    const moved = play(s, ctx, [as(A), { type: 'action/edit', id, patch: { progress: 'in progress' } }]);
    expect(moved.actions[0]).toMatchObject({ stage: 'planted', progress: 'in progress' });
  });

  test('a due date must be a calendar date', () => {
    const { ctx, s, id } = inActions();
    expect(
      outcome(attempt(s, ctx, as(A), { type: 'action/edit', id, patch: { owner: 'nobody' as PlayerId } })),
    ).toBe('no-such-player');
    expect(outcome(attempt(s, ctx, as(A), { type: 'action/edit', id, patch: { due: 'Friday' } }))).toBe(
      'invalid-date',
    );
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
      owner: null,
      due: null,
      ownerHint: 'Ben',
      from: id,
    });
    s = play(s, ctx, [as(A), { type: 'previous/mark', id, status: { kind: 'rescoped', outcome: 'half of it', ownerHint: 'Ana', due: null } }]);
    expect(s.actions).toHaveLength(1);
    expect(s.actions[0]).toMatchObject({ outcome: 'half of it', ownerHint: 'Ana', due: null, from: id });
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

  test('a rescoped mark hands its wording, owner hint and date to the draft', () => {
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
        ownerHint: 'Cyd',
        due: '2026-11-02',
        owner: null,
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

  test('a carried mark keeps the due only when it is a calendar date', () => {
    const { ctx, s, ids } = inReview(
      { text: 'dated', ownerHint: 'Ben', due: '2026-10-30' },
      { text: 'loose', ownerHint: '', due: 'Friday' },
    );
    const out = play(
      s,
      ctx,
      [as(A), { type: 'previous/mark', id: ids[0]!, status: { kind: 'carried' } }],
      [as(A), { type: 'previous/mark', id: ids[1]!, status: { kind: 'carried' } }],
    );
    expect(out.actions.map((a) => [a.from, a.outcome, a.ownerHint, a.due])).toEqual([
      [ids[0], 'dated', 'Ben', '2026-10-30'],
      [ids[1], 'loose', '', null],
    ]);
  });

  test('a carried draft needs an owner and a date before it plants', () => {
    const { ctx, s, ids } = inReview({ text: 'loose', ownerHint: 'Ben', due: 'Friday' });
    let out = play(s, ctx, [as(A), { type: 'previous/mark', id: ids[0]!, status: { kind: 'carried' } }]);
    out = goTo(out, ctx, 'actions');
    const id = out.actions[0]!.id;
    const r = attempt(out, ctx, as(A), { type: 'action/plant', id });
    expect(r.ok ? null : r.error).toEqual({ code: 'not-plantable', missing: ['owner', 'due'] });
    out = play(
      out,
      ctx,
      [as(A), { type: 'action/edit', id, patch: { owner: B, due: '2026-10-30' } }],
      [as(A), { type: 'action/plant', id }],
    );
    expect(out.actions[0]).toMatchObject({ stage: 'planted', owner: B, due: '2026-10-30', from: ids[0] });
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
      [as(F), { type: 'timer/resume' }],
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
