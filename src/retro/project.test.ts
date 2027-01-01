import { describe, expect, test } from 'vitest';
import { project, type HoldsPlayerId, type PlayerView } from './project';
import { can } from './rules';
import {
  A,
  B,
  C,
  EVERYONE,
  F,
  PLAYER_TYPES,
  ROOM,
  SAMPLE,
  add,
  as,
  attempt,
  goTo,
  joined,
  outcome,
  play,
  room,
  testCtx,
  tick,
} from './testkit';
import { PHASES, type Author, type CardId, type PlayerId, type RetroState, type ThemeId } from './types';

const ANONYMOUS = ['pending', 'myCards', 'cards', 'themes', 'mood', 'health', 'votes', 'confidence', 'rating'] as const;
const json = (v: unknown) => JSON.stringify(v);
const section = (v: PlayerView) => json(ANONYMOUS.map((k) => v[k]));

/** Ana and Ben each draft two cards in gather. Moods were logged by three players. */
function drafted() {
  const ctx = testCtx(3);
  let s = play(
    room(ctx),
    ctx,
    [as(A), { type: 'mood/log', mood: 1 }],
    [as(B), { type: 'mood/log', mood: 3 }],
    [as(C), { type: 'mood/log', mood: 3 }],
  );
  s = play(
    goTo(s, ctx, 'gather'),
    ctx,
    add(A, 'ana secret one'),
    add(A, 'ana secret two', 'improve'),
    add(B, 'ben secret one'),
    add(B, 'ben secret two', 'ask'),
  );
  return { ctx, s };
}

/** drafted(), then revealed, clustered, a ping on an Ana card, a late Cyd draft, votes closed. */
function everything(closeVoting = true) {
  const { ctx, s: d } = drafted();
  let s = play(goTo(d, ctx, 'cluster'), ctx, [as(F), { type: 'cards/reveal', force: false }]);
  const id = (text: string) => s.revealed.find((c) => c.text === text)!.id;
  s = play(
    s,
    ctx,
    [as(A), { type: 'theme/create', name: 'First', cards: [id('ana secret one'), id('ben secret one')] }],
    [as(B), { type: 'theme/create', name: 'Second', cards: [id('ana secret two'), id('ben secret two')] }],
    [as(B), { type: 'clarify/ping', card: id('ana secret two') }],
    add(C, 'cyd late draft'),
  );
  const [t1, t2] = s.themes.map((t) => t.id);
  s = play(
    goTo(s, ctx, 'vote'),
    ctx,
    [as(A), { type: 'vote/cast', theme: t2! }],
    [as(B), { type: 'vote/cast', theme: t1! }],
    [as(C), { type: 'vote/cast', theme: t2! }],
    [as(C), { type: 'vote/take', theme: t2! }],
  );
  if (closeVoting) s = play(s, ctx, [as(F), { type: 'voting/close' }]);
  return { ctx, s, id, t1: t1!, t2: t2! };
}

describe('pending cards', () => {
  test('another player draft text never reaches any other viewer, the facilitator included', () => {
    const { s } = drafted();
    for (const viewer of EVERYONE) {
      const view = json(project(s, viewer));
      expect(view.includes('ana secret one'), viewer).toBe(viewer === A);
      expect(view.includes('ben secret two'), viewer).toBe(viewer === B);
    }
  });

  test('pending counts other players drafts only, per column', () => {
    const { ctx, s: d } = drafted();
    const s = play(d, ctx, tick);
    expect(project(s, A).pending).toEqual({ well: 1, improve: 0, ask: 1 });
    expect(project(s, B).pending).toEqual({ well: 1, improve: 1, ask: 0 });
    expect(project(s, C).pending).toEqual({ well: 2, improve: 1, ask: 1 });
    expect(project(s, A).myCards.map((c) => c.text)).toEqual(['ana secret one', 'ana secret two']);
  });

  test('draft ids reach only their author', () => {
    const { s } = drafted();
    const benDrafts = project(s, B).myCards.map((c) => c.ref.id);
    expect(benDrafts).toHaveLength(2);
    for (const viewer of [F, A, C]) {
      const view = json(project(s, viewer));
      for (const id of benDrafts) expect(view, viewer).not.toContain(id);
    }
  });

  test('the facilitator sees another player draft exactly as a bystander does', () => {
    const { s } = drafted();
    const f = project(s, F);
    const c = project(s, C);
    expect([f.pending, f.myCards, f.cards]).toEqual([c.pending, c.myCards, c.cards]);
  });
});

describe('revealed cards', () => {
  test('card ids after a batch share nothing with ids any view showed before it', () => {
    const { ctx, s: d } = drafted();
    const before = EVERYONE.flatMap((v) => project(d, v).myCards.map((c) => c.ref.id));
    expect(before).toHaveLength(4);
    const s = play(d, ctx, [as(F), { type: 'cards/reveal', force: false }]);
    for (const viewer of EVERYONE) {
      const view = json(project(s, viewer));
      for (const id of before) expect(view, viewer).not.toContain(id);
    }
  });

  test('myCards lists drafts only until authors are revealed, then the writer\'s revealed cards too', () => {
    const { ctx, s: d } = drafted();
    const r = play(d, ctx, [as(F), { type: 'cards/reveal', force: false }], add(A, 'ana late'));
    expect(project(r, A).myCards.map((c) => c.text)).toEqual(['ana late']);
    expect(project(r, B).myCards).toEqual([]);
    const latched = play(r, ctx, [as(F), { type: 'authors/reveal' }]);
    const mine = project(latched, A).myCards;
    expect(mine.map((c) => c.ref.kind)).toEqual(['draft', 'revealed', 'revealed']);
    expect(mine.slice(1).map((c) => c.text).sort()).toEqual(['ana secret one', 'ana secret two']);
    expect(project(latched, C).myCards).toEqual([]);
  });

  test('before authors are revealed, the writer and a bystander are sent the same retro but for who they are and their own mood', () => {
    const { ctx, s: d } = drafted();
    const s = play(d, ctx, [as(F), { type: 'cards/reveal', force: false }]);
    const { you: _a, mood: _am, ...ana } = project(s, A);
    const { you: _c, mood: _cm, ...cyd } = project(s, C);
    expect(ana).toEqual(cyd);
  });

  test('every view counts reveal batches, from zero before the first', () => {
    const { ctx, s: d } = drafted();
    for (const viewer of EVERYONE) expect(project(d, viewer).batches, viewer).toBe(0);
    let s = play(d, ctx, [as(F), { type: 'cards/reveal', force: false }]);
    for (const viewer of EVERYONE) expect(project(s, viewer).batches, viewer).toBe(1);
    s = play(s, ctx, add(C, 'cyd late draft'), [as(F), { type: 'cards/reveal', force: true }]);
    for (const viewer of EVERYONE) expect(project(s, viewer).batches, viewer).toBe(2);
  });

  test('before the authors latch a public card carries exactly id, column, text and theme', () => {
    const { s } = everything();
    expect(s.authorsRevealed).toBe(false);
    for (const viewer of EVERYONE) {
      for (const card of project(s, viewer).cards) {
        expect(Object.keys(card).sort()).toEqual(['column', 'id', 'text', 'theme']);
      }
    }
  });

  test('before the authors latch no serialised view carries an author key', () => {
    const { ctx, s: d } = drafted();
    const states = [d, play(d, ctx, [as(F), { type: 'cards/reveal', force: false }]), everything().s];
    for (const s of states) {
      for (const viewer of EVERYONE) expect(json(project(s, viewer)), viewer).not.toContain('"author":');
    }
  });

  test('no player id appears anywhere in the anonymous surface of any view', () => {
    const { s } = everything();
    for (const viewer of EVERYONE) {
      const surface = section(project(s, viewer));
      for (const id of EVERYONE) expect(surface, `${viewer} sees ${id}`).not.toContain(id);
    }
  });

  test('a clarify ping changes no view, so no viewer learns it happened', () => {
    const { s, ctx, id } = everything();
    const pinged = play(goTo(s, ctx, 'cluster'), ctx, [as(B), { type: 'clarify/ping', card: id('ana secret two') }]);
    for (const viewer of EVERYONE) expect(project(pinged, viewer), viewer).toEqual(project(goTo(s, ctx, 'cluster'), viewer));
  });
});

const reveal = [as(F), { type: 'cards/reveal', force: true }] as const;
const revealAuthors = [as(F), { type: 'authors/reveal' }] as const;

/** drafted(), one batch revealed, then authors revealed. */
function attributed() {
  const { ctx, s: d } = drafted();
  return { ctx, s: play(d, ctx, reveal, revealAuthors) };
}

/** Every revealed card in every view carries its writer's join values, and nothing else. */
function expectAttributed(s: RetroState, viewers: readonly PlayerId[]) {
  const writer = (id: CardId): Author => {
    const p = s.players.find((x) => x.id === s.authorship[id])!;
    return { initials: p.initials, colour: p.colour };
  };
  for (const viewer of viewers) {
    const cards = project(s, viewer).cards;
    expect(cards.length, viewer).toBe(s.revealed.length);
    for (const card of cards) {
      expect(Object.keys(card.author ?? {}).sort(), viewer).toEqual(['colour', 'initials']);
      expect(card.author, viewer).toEqual(writer(card.id));
    }
    const ids = s.players.map((p) => p.id);
    for (const id of ids) expect(json(cards), `${viewer} sees ${id}`).not.toContain(id);
    for (const id of ids) expect(section(project(s, viewer)), `${viewer} sees ${id}`).not.toContain(id);
  }
}

describe('reveal authors', () => {
  test('after the latch every revealed card carries its author and no card carries a player id', () => {
    const { s } = attributed();
    expectAttributed(s, EVERYONE);
    expect(project(s, C).cards.map((c) => c.author?.initials).sort()).toEqual(['AN', 'AN', 'BE', 'BE']);
  });

  test('cards revealed in a later batch are attributed too', () => {
    const { ctx, s: a } = attributed();
    const s = play(a, ctx, add(C, 'cyd later'), add(F, 'fay later'), reveal);
    expect(s.batches).toBe(2);
    expectAttributed(s, EVERYONE);
    const later = project(s, A).cards.find((c) => c.text === 'cyd later');
    expect(later?.author).toEqual({ initials: 'CY', colour: joined(C).colour });
  });

  test('a player who joins after the latch gets authors on their first view', () => {
    const { ctx, s: a } = attributed();
    const D = 'player-dee' as PlayerId;
    const s = play(a, ctx, [ROOM, { type: 'player/join', player: D, name: 'Dee', initials: 'de', colour: '#FBC49A' }]);
    expectAttributed(s, [D]);
  });

  test('phase/back and phase/advance leave the latch on', () => {
    const { ctx, s: a } = attributed();
    let s = goTo(a, ctx, 'context');
    expect(s.authorsRevealed).toBe(true);
    s = goTo(s, ctx, 'actions');
    expect(s.authorsRevealed).toBe(true);
    expectAttributed(s, EVERYONE);
  });

  test('two players with the same initials are told apart by colour', () => {
    const ctx = testCtx();
    const J1 = 'player-jo' as PlayerId;
    const J2 = 'player-jm' as PlayerId;
    let s = play(
      room(ctx),
      ctx,
      [ROOM, { type: 'player/join', player: J1, name: 'Jo', initials: 'JM', colour: '#A9D8F5' }],
      [ROOM, { type: 'player/join', player: J2, name: 'Jim', initials: 'jm', colour: '#F4A6A6' }],
    );
    s = play(goTo(s, ctx, 'gather'), ctx, add(J1, 'from jo'), add(J2, 'from jim'), reveal, revealAuthors);
    const cards = project(s, A).cards;
    const plate = (text: string) => cards.find((c) => c.text === text)?.author;
    expect(plate('from jo')).toEqual({ initials: 'JM', colour: '#A9D8F5' });
    expect(plate('from jim')).toEqual({ initials: 'JM', colour: '#F4A6A6' });
    expectAttributed(s, [...EVERYONE, J1, J2]);
  });

  test('every view reports the latch', () => {
    const { ctx, s: d } = drafted();
    const r = play(d, ctx, reveal);
    for (const viewer of EVERYONE) expect(project(r, viewer).authorsRevealed, viewer).toBe(false);
    const s = play(r, ctx, revealAuthors);
    for (const viewer of EVERYONE) expect(project(s, viewer).authorsRevealed, viewer).toBe(true);
  });
});

describe('stepped pending counts', () => {
  test('drafts added or deleted between ticks leave other viewers pending unchanged until the next due tick', () => {
    const { ctx, s: d } = drafted();
    let s = play(d, ctx, tick);
    const before = EVERYONE.map((v) => project(s, v).pending);
    const anaFirst = project(s, A).myCards[0]!.ref;
    ctx.now += 29_999;
    s = play(s, ctx, add(C, 'cyd new', 'ask'), [as(A), { type: 'card/delete', card: anaFirst }], tick);
    expect(EVERYONE.map((v) => project(s, v).pending)).toEqual(before);
    expect(project(s, C).myCards.map((c) => c.text)).toEqual(['cyd new']);
    expect(project(s, A).myCards.map((c) => c.text)).toEqual(['ana secret two']);
    ctx.now += 1;
    s = play(s, ctx, tick);
    expect(project(s, F).pending).toEqual({ well: 1, improve: 1, ask: 2 });
    expect(project(s, C).pending).toEqual({ well: 1, improve: 1, ask: 1 });
    expect(project(s, A).pending).toEqual({ well: 1, improve: 0, ask: 2 });
  });

  test('a tick before thirty seconds returns the same state; at thirty seconds it refreshes', () => {
    const { ctx, s: d } = drafted();
    const s = play(d, ctx, tick);
    expect(s.pendingSnapshot.at).toBe(1_000);
    ctx.now = 1_000 + 29_999;
    const early = attempt(s, ctx, ROOM, { type: 'room/tick' });
    expect(early.ok && early.value).toBe(s);
    ctx.now = 1_000 + 30_000;
    const due = attempt(s, ctx, ROOM, { type: 'room/tick' });
    expect(due.ok && due.value).not.toBe(s);
    expect(due.ok && due.value.pendingSnapshot.at).toBe(31_000);
  });

  test('a due tick moves the refresh time even when no count changed', () => {
    const { ctx, s: d } = drafted();
    let s = play(d, ctx, tick);
    const first = project(s, F).pending;
    ctx.now += 30_000;
    s = play(s, ctx, tick);
    expect(s.pendingSnapshot.at).toBe(31_000);
    ctx.now += 100;
    s = play(s, ctx, add(C, 'quiet spell draft'), tick);
    expect(project(s, F).pending).toEqual(first);
  });

  test('a reveal zeroes every pending count in the same state that shows the batch', () => {
    const { ctx, s: d } = drafted();
    const s = play(d, ctx, tick, reveal);
    for (const viewer of EVERYONE) expect(project(s, viewer).pending, viewer).toEqual({ well: 0, improve: 0, ask: 0 });
    expect(s.pendingSnapshot).toEqual({ at: 1_000, byAuthor: {} });
  });

  test('every viewer sees when the counts were refreshed, and no draft moves that time', () => {
    const { ctx, s: d } = drafted();
    const seen = (s: RetroState) => EVERYONE.map((v) => project(s, v).pendingAt);
    expect(seen(d)).toEqual(EVERYONE.map(() => null));
    let s = play(d, ctx, tick);
    ctx.now += 20_000;
    s = play(s, ctx, add(C, 'cyd new'), tick);
    expect(seen(s)).toEqual(EVERYONE.map(() => 1_000));
    ctx.now += 10_000;
    s = play(s, ctx, tick);
    expect(seen(s)).toEqual(EVERYONE.map(() => 31_000));
    ctx.now += 5_000;
    s = play(s, ctx, reveal);
    expect(seen(s)).toEqual(EVERYONE.map(() => 36_000));
    expect(seen(goTo(s, ctx, 'cluster'))).toEqual(EVERYONE.map(() => 36_000));
    expect(seen(goTo(s, ctx, 'vote'))).toEqual(EVERYONE.map(() => null));
  });

  test('a removed player drafts keep counting after the next refresh', () => {
    const { ctx, s: d } = drafted();
    let s = play(d, ctx, add(C, 'cyd draft'), tick);
    const before = project(s, A).pending;
    ctx.now += 30_000;
    s = play(s, ctx, [as(F), { type: 'player/remove', player: C }], tick);
    expect(project(s, A).pending).toEqual(before);
  });
});

describe('moods', () => {
  test('before close the mood section is a bare count and the viewer own mood', () => {
    const ctx = testCtx();
    const s = play(room(ctx), ctx, [as(A), { type: 'mood/log', mood: 4 }], [
      as(B),
      { type: 'mood/log', mood: 0 },
    ]);
    expect(project(s, A).mood).toEqual({ kind: 'open', logged: 2, mine: 4 });
    expect(project(s, C).mood).toEqual({ kind: 'open', logged: 2, mine: null });
  });

  test('after close a histogram appears only once three moods were logged', () => {
    const ctx = testCtx();
    const two = play(
      room(ctx),
      ctx,
      [as(A), { type: 'mood/log', mood: 4 }],
      [as(B), { type: 'mood/log', mood: 0 }],
    );
    const closedTwo = play(two, ctx, [as(F), { type: 'moods/close' }]);
    expect(project(closedTwo, A).mood).toEqual({ kind: 'closed', histogram: null, mine: 4 });
    const three = play(two, ctx, [as(C), { type: 'mood/log', mood: 4 }], [as(F), { type: 'moods/close' }]);
    expect(project(three, F).mood).toEqual({ kind: 'closed', histogram: [1, 0, 0, 0, 2], mine: null });
    expect(outcome(attempt(three, ctx, as(F), { type: 'mood/log', mood: 2 }))).toBe('moods-closed');
  });

  test('serialised, an open check carries the count and only the viewer own mood', () => {
    const ctx = testCtx();
    const logged = [[A, 0], [B, 2], [C, 4]] as const;
    const s = play(room(ctx), ctx, ...logged.map(([p, mood]) => [as(p), { type: 'mood/log', mood }] as const));
    expect(json(project(s, F).mood)).toBe('{"kind":"open","logged":3,"mine":null}');
    for (const [viewer, mood] of logged) {
      expect(json(project(s, viewer).mood)).toBe(`{"kind":"open","logged":3,"mine":${mood}}`);
    }
    const closed = play(s, ctx, [as(F), { type: 'moods/close' }]);
    expect(json(project(closed, F).mood)).toBe('{"kind":"closed","histogram":[1,0,1,0,1],"mine":null}');
    const two = play(
      room(ctx),
      ctx,
      [as(A), { type: 'mood/log', mood: 0 }],
      [as(B), { type: 'mood/log', mood: 4 }],
      [as(F), { type: 'moods/close' }],
    );
    expect(json(project(two, F).mood)).toBe('{"kind":"closed","histogram":null,"mine":null}');
    expect(json(project(two, A).mood)).toBe('{"kind":"closed","histogram":null,"mine":0}');
  });
});

describe('votes', () => {
  function cast(closeVoting: boolean) {
    const { ctx, s: e, t1, t2 } = everything(false);
    const mine: Record<PlayerId, ThemeId[]> = { [F]: [t1, t1, t1], [A]: [t1, t2], [B]: [t2, t2, t1], [C]: [] };
    const pebbles = (who: PlayerId) => mine[who] ?? [];
    const steps = EVERYONE.flatMap((who) => [
      ...(e.votes[who] ?? []).map((t) => [as(who), { type: 'vote/take', theme: t }] as const),
      ...pebbles(who).map((t) => [as(who), { type: 'vote/cast', theme: t }] as const),
    ]);
    let s = play(e, ctx, ...steps);
    if (closeVoting) s = play(s, ctx, [as(F), { type: 'voting/close' }]);
    return { s, t1, t2, pebbles };
  }

  test('while open each viewer gets only their own pebbles and a spent count, and no tally of any kind', () => {
    const { s, pebbles } = cast(false);
    for (const viewer of EVERYONE) {
      const view = project(s, viewer);
      expect(view.votes, viewer).toEqual({ kind: 'open', mine: pebbles(viewer), spent: 2 });
      for (const key of ['tallies', 'order', 'agenda']) expect(json(view), viewer).not.toContain(`"${key}"`);
    }
  });

  test('after close every view gets the tallies, the order and the agenda', () => {
    const { s, t1, t2, pebbles } = cast(true);
    for (const viewer of EVERYONE) {
      expect(project(s, viewer).votes, viewer).toEqual({
        kind: 'closed',
        mine: pebbles(viewer),
        spent: 2,
        tallies: { [t1]: 5, [t2]: 3 },
        order: [t1, t2],
        agenda: { kind: 'clear', topics: [t1, t2] },
      });
    }
  });

  test('ties rank by creation order', () => {
    const { s, t1, t2 } = everything();
    expect(project(s, F).votes).toMatchObject({ tallies: { [t1]: 1, [t2]: 1 }, order: [t1, t2] });
  });

  test('a higher tally ranks first', () => {
    const { ctx, s: e, t1, t2 } = everything(false);
    const s = play(e, ctx, [as(F), { type: 'vote/cast', theme: t2 }], [
      as(F),
      { type: 'voting/close' },
    ]);
    expect(project(s, C).votes).toMatchObject({ tallies: { [t1]: 1, [t2]: 2 }, order: [t2, t1] });
  });

  test('spent counts present and away players but not removed ones', () => {
    const { s } = cast(false);
    const ctx = testCtx();
    expect(project(play(s, ctx, [as(F), { type: 'player/remove', player: B }]), A).votes).toMatchObject({ spent: 1 });
  });
});

describe('removal and players', () => {
  test('removing a player changes no pending count, histogram or tally', () => {
    const { ctx, s } = everything();
    const removed = play(s, ctx, [as(F), { type: 'player/remove', player: C }]);
    const pick = (v: PlayerView) => [v.pending, v.mood, v.votes, v.cards];
    expect(pick(project(removed, A))).toEqual(pick(project(s, A)));
    expect(project(removed, A).players.map((p) => p.id)).toEqual([F, A, B]);
  });
});

describe('hands up', () => {
  test('every viewer gets the same queue, and the queue is the only place it names anyone', () => {
    const { ctx, s: e, t2 } = everything();
    const s = play(e, ctx, [as(F), { type: 'topic/start', theme: t2 }], [as(C), { type: 'hand/raise' }], [as(A), { type: 'hand/raise' }]);
    for (const viewer of EVERYONE) expect(project(s, viewer).hands, viewer).toEqual([C, A]);
    // Raising a hand changes nothing in the anonymous surface (D5).
    const before = play(e, ctx, [as(F), { type: 'topic/start', theme: t2 }]);
    for (const viewer of EVERYONE) expect(section(project(s, viewer))).toBe(section(project(before, viewer)));
  });
});

describe('topic notes', () => {
  test('every viewer reads the same notes, and nothing says who wrote them', () => {
    const { ctx, s: e, t2 } = everything();
    const running = play(e, ctx, [as(F), { type: 'topic/start', theme: t2 }]);
    const s = play(running, ctx, [as(F), { type: 'topic/note', theme: t2, text: 'Try it for a week' }]);
    for (const viewer of EVERYONE) {
      expect(project(s, viewer)).toEqual({ ...project(running, viewer), topicNotes: { [t2]: 'Try it for a week' } });
    }
  });
});

describe('can', () => {
  test('agrees with reduce on role and phase gates for every event in every phase', () => {
    const ctx = testCtx();
    for (const phase of PHASES) {
      const s = goTo(room(ctx), ctx, phase);
      for (const viewer of [F, A]) {
        const view = project(s, viewer);
        for (const type of PLAYER_TYPES) {
          const gate = can(view, type);
          const code = outcome(attempt(s, ctx, as(viewer), SAMPLE[type]));
          const label = `${type} by ${viewer} in ${phase}`;
          if (gate.ok) {
            expect(['not-facilitator', 'wrong-phase'], label).not.toContain(code);
          } else {
            expect(code, label).toBe(gate.why);
          }
        }
      }
    }
  });
});

describe('compile-time guard', () => {
  test('flags a player id or an untyped string on the anonymous surface', () => {
    const flagged: [
      HoldsPlayerId<{ author: PlayerId }>,
      HoldsPlayerId<{ author: string }>,
      HoldsPlayerId<{ cards: { by: PlayerId | null }[] }>,
      HoldsPlayerId<{ name: PlayerId }>,
      HoldsPlayerId<{ author: { initials: string; colour: string } }>,
    ] = [true, true, true, true, true];
    const clean: [
      HoldsPlayerId<{ id: CardId; text: string; theme: ThemeId | null }>,
      HoldsPlayerId<{ kind: 'open'; logged: number }>,
      HoldsPlayerId<{ author?: Author }>,
    ] = [false, false, false];
    expect([flagged, clean]).toEqual([[true, true, true, true, true], [false, false, false]]);
  });
});

describe('crystal', () => {
  test('every viewer sees the projected card id, and its text only through cards', () => {
    const { ctx, s: e } = everything();
    const id = e.revealed.find((c) => c.text === 'ben secret two')!.id;
    const s = play(e, ctx, [as(C), { type: 'crystal/place', card: id }]);
    for (const viewer of EVERYONE) {
      const v = project(s, viewer);
      expect(v.crystal).toBe(id);
      expect(v.cards.find((c) => c.id === v.crystal)?.text).toBe('ben secret two');
    }
    expect(project(play(s, ctx, [as(A), { type: 'crystal/clear' }]), A).crystal).toBeNull();
  });
});
