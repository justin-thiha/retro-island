import { describe, expect, test } from 'vitest';
import { decodeRecord, encodeRecord } from '../../server/record';
import { encode, newEntityId, PALETTE, parseServerMessage } from '../net/protocol';
import { DEFAULT_EXTRAS } from '../toys/extras';
import { HEALTH_STATEMENTS, STATEMENT_MAX } from './health';
import { initialState } from './initial';
import { project } from './project';
import { LIMITS } from './rules';
import { A, add, as, attempt, B, F, goTo, outcome, play, ROOM, room, testCtx } from './testkit';
import type { Ctx, PlayerId, PrevStatus, RetroEvent, RetroState } from './types';

const cards = (who: PlayerId, n: number) => Array.from({ length: n }, (_, i) => add(who, `${who} ${i}`));
const drafts = (n: number) => Array.from({ length: n }, (_, i) => [as(A), { type: 'action/draft', outcome: `o${i}` }] as const);
const reveal = [as(F), { type: 'cards/reveal', force: true }] as const;
const reload = (s: RetroState): RetroState =>
  decodeRecord(encodeRecord({ v: 1, createdAt: 0, retro: s, extras: DEFAULT_EXTRAS, claimants: [], resumed: {} })).retro;

/** Cluster, with every one of `n` cards in a theme of its own. */
function themed(ctx: Ctx, n: number): RetroState {
  const each = LIMITS.cardsEach;
  const s = play(goTo(room(ctx), ctx, 'gather'), ctx, ...cards(A, Math.min(n, each)), ...cards(B, Math.max(0, n - each)), reveal);
  return s.revealed.slice(0, LIMITS.themes).reduce(
    (acc, c, i) => play(acc, ctx, [as(A), { type: 'theme/create', name: `t${i}`, cards: [c.id] }]),
    goTo(s, ctx, 'cluster'),
  );
}

describe('cards', () => {
  test('a writer gets their limit, is refused one more, and can write again after a delete', () => {
    const ctx = testCtx();
    const s = play(goTo(room(ctx), ctx, 'gather'), ctx, ...cards(A, LIMITS.cardsEach));
    expect(attempt(s, ctx, ...add(A, 'one more'))).toEqual({ ok: false, error: { code: 'too-many-cards' } });
    const fewer = play(s, ctx, [as(A), { type: 'card/delete', card: { kind: 'draft', id: s.drafts[0]!.id } }]);
    expect(outcome(attempt(fewer, ctx, ...add(A, 'one more')))).toBe('ok');
  });

  test('nobody is refused, or answered differently, because of cards others hold face down (D5)', () => {
    const ctx = testCtx();
    const quiet = goTo(room(ctx), ctx, 'gather');
    const busy = play(quiet, ctx, ...cards(B, LIMITS.cardsEach), ...cards(F, LIMITS.cardsEach));
    for (let n = 0; n <= LIMITS.cardsEach; n++) {
      const [q, b] = [quiet, busy].map((s) => attempt(play(s, ctx, ...cards(A, n)), ctx, ...add(A, 'next')));
      expect(q!.ok).toBe(n < LIMITS.cardsEach);
      expect(b!.ok ? 'ok' : b!.error).toEqual(q!.ok ? 'ok' : q!.error);
    }
  });

  test('a reveal is never refused, and a revealed card still counts for its writer', () => {
    const ctx = testCtx();
    const full = play(goTo(room(ctx), ctx, 'gather'), ctx, ...cards(A, LIMITS.cardsEach), ...cards(F, LIMITS.cardsEach), reveal);
    expect(full.revealed).toHaveLength(2 * LIMITS.cardsEach);
    expect(outcome(attempt(full, ctx, ...add(A, 'one more')))).toBe('too-many-cards');
    expect(outcome(attempt(full, ctx, ...add(B, 'first')))).toBe('ok');
  });
});

describe('themes', () => {
  test('one over the limit is refused; a merge makes room, and a theme that only replaces another fits', () => {
    const ctx = testCtx();
    const s = themed(ctx, LIMITS.themes + 1);
    expect(s.themes).toHaveLength(LIMITS.themes);
    const loose = s.revealed.find((c) => c.theme === null)!.id;
    const more: RetroEvent = { type: 'theme/create', name: 'more', cards: [loose] };
    expect(outcome(attempt(s, ctx, as(A), more))).toBe('too-many-themes');
    // Its last card leaves the old theme, so that one goes and the count stays.
    expect(outcome(attempt(s, ctx, as(A), { ...more, cards: [s.revealed[0]!.id] }))).toBe('ok');
    const merged = play(s, ctx, [as(A), { type: 'theme/merge', from: s.themes[0]!.id, into: s.themes[1]!.id }]);
    expect(outcome(attempt(merged, ctx, as(A), more))).toBe('ok');
  });
});

describe('actions', () => {
  test('one over the limit is refused, planted or not, and a remove makes room', () => {
    const ctx = testCtx();
    const s = play(goTo(room(ctx), ctx, 'actions'), ctx, ...drafts(LIMITS.actions));
    const more: RetroEvent = { type: 'action/draft', outcome: 'more' };
    expect(outcome(attempt(s, ctx, as(B), more))).toBe('too-many-actions');
    expect(outcome(attempt(s, ctx, as(B), { ...more, plant: true }))).toBe('too-many-actions');
    expect(outcome(attempt(s, ctx, as(B), { type: 'action/plant', id: s.actions[0]!.id }))).toBe('ok');
    const fewer = play(s, ctx, [as(B), { type: 'action/remove', id: s.actions[0]!.id }]);
    expect(outcome(attempt(fewer, ctx, as(B), more))).toBe('ok');
  });

  test('carrying a signpost counts too', () => {
    const ctx = testCtx();
    let s = play(room(ctx), ctx, [as(F), { type: 'previous/set', items: [{ text: 'old', ownerHint: '', due: '' }] }]);
    s = goTo(play(goTo(s, ctx, 'actions'), ctx, ...drafts(LIMITS.actions)), ctx, 'review');
    const mark = (kind: 'carried' | 'done'): RetroEvent => ({ type: 'previous/mark', id: s.previous[0]!.id, status: { kind } });
    expect(outcome(attempt(s, ctx, as(A), mark('carried')))).toBe('too-many-actions');
    expect(outcome(attempt(s, ctx, as(A), mark('done')))).toBe('ok');
  });
});

test('a room saved over every cap loads, works and can be cut back, but takes no more', () => {
  const ctx = testCtx();
  const over = <T extends { readonly id: string }>(items: readonly T[], n: number): T[] =>
    Array.from({ length: n }, (_, i) => ({ ...items[i % items.length]!, id: `over-${i}` }) as T);

  const base = play(goTo(room(ctx), ctx, 'gather'), ctx, add(A, 'x'));
  const gather = reload({ ...base, drafts: over(base.drafts, LIMITS.cardsEach + 5) });
  expect(gather.drafts).toHaveLength(LIMITS.cardsEach + 5);
  expect(outcome(attempt(gather, ctx, ...add(A, 'more')))).toBe('too-many-cards');
  const cut = play(gather, ctx, [as(A), { type: 'card/delete', card: { kind: 'draft', id: gather.drafts[0]!.id } }], reveal);
  expect(cut.revealed).toHaveLength(LIMITS.cardsEach + 4);

  const wrap = play(goTo(cut, ctx, 'actions'), ctx, ...drafts(1));
  const actions = reload({ ...wrap, actions: over(wrap.actions, LIMITS.actions + 5) });
  expect(outcome(attempt(actions, ctx, ...drafts(1)[0]!))).toBe('too-many-actions');
  const removed = play(actions, ctx, [as(A), { type: 'action/remove', id: actions.actions[0]!.id }]);
  expect(goTo(removed, ctx, 'done').actions).toHaveLength(LIMITS.actions + 4);

  const few = themed(ctx, 4);
  const themes = reload({ ...few, themes: [...few.themes, ...over(few.themes, LIMITS.themes)], revealed: [...few.revealed, ...Array.from({ length: LIMITS.themes }, (_, i) => ({ ...few.revealed[0]!, id: `card-${i}` as never, theme: `over-${i}` as never })), { ...few.revealed[0]!, id: 'loose' as never, theme: null }] });
  expect(outcome(attempt(themes, ctx, as(A), { type: 'theme/create', name: 'more', cards: ['loose' as never] }))).toBe('too-many-themes');
  const [from, into] = themes.themes;
  expect(play(themes, ctx, [as(A), { type: 'theme/merge', from: from!.id, into: into!.id }]).themes).toHaveLength(LIMITS.themes + 3);
});

test('with every collection at its cap and every text at its limit, a view still reaches its player', () => {
  const ctx = { ...testCtx(), ids: newEntityId };
  const people = PALETTE.map((colour, i) => ({ id: `player-${String(i).padStart(5, '0')}` as PlayerId, colour }));
  const host = people[0]!.id;
  // A control character is the longest thing JSON can make of one character: six bytes. The ends survive trimming.
  const text = (n: number) => `a${'\u0001'.repeat(n - 2)}a`;
  const long = text(LIMITS.longText);
  let s = play(
    initialState(),
    ctx,
    ...people.map(({ id, colour }) => [ROOM, { type: 'player/join', player: id, name: '😀'.repeat(24), initials: 'WWW', colour }] as const),
    [ROOM, { type: 'facilitator/claim', player: host }],
    [as(host), { type: 'room/purpose', text: long }],
    [as(host), { type: 'room/icebreaker', text: long }],
    [as(host), { type: 'health/set', statements: Array.from({ length: HEALTH_STATEMENTS.max }, (_, i) => `${i}${text(STATEMENT_MAX - 1)}`) }],
    [as(host), { type: 'phase/advance' }],
  );
  const items = Array.from({ length: LIMITS.previous }, () => ({ text: long, ownerHint: long, due: long, kind: 'experiment' as const, waited: LIMITS.waited }));
  const mark = (status: PrevStatus) => s.previous.map((p) => [as(host), { type: 'previous/mark', id: p.id, status }] as const);
  // Only a carried signpost gives its action a due hint, the one text a new action lacks. Planted ones outlive the next list.
  while (s.actions.length < LIMITS.actions) {
    // The odd ones first, so every signpost of the last list has its planted action and can be re-scoped.
    const take = (LIMITS.actions - s.actions.length) % LIMITS.previous || LIMITS.previous;
    s = play(goTo(s, ctx, 'review', host), ctx, [as(host), { type: 'previous/set', items }]);
    s = goTo(play(s, ctx, ...mark({ kind: 'carried' }).slice(0, take)), ctx, 'actions', host);
    s = play(s, ctx, ...s.actions.map((a) => [as(host), { type: 'action/plant', id: a.id }] as const));
    s = play(s, ctx, ...s.actions.map((a) => [as(host), { type: 'action/edit', id: a.id, patch: { link: long } }] as const));
  }
  const rescoped = { kind: 'rescoped', outcome: long, ownerHint: long, due: '2026-10-20' } as const;
  s = play(goTo(s, ctx, 'review', host), ctx, ...mark(rescoped));
  s = goTo(s, ctx, 'gather', host);
  for (const { id } of people) for (let i = 0; i < LIMITS.cardsEach; i++) s = play(s, ctx, add(id, text(LIMITS.cardText)));
  s = play(s, ctx, [as(host), { type: 'cards/reveal', force: false }], [as(host), { type: 'authors/reveal' }], [as(host), { type: 'phase/advance' }]);
  for (const c of s.revealed.slice(0, LIMITS.themes)) s = play(s, ctx, [as(host), { type: 'theme/create', name: text(LIMITS.shortText), cards: [c.id] }]);
  s = play(s, ctx, [as(host), { type: 'phase/advance' }], [as(host), { type: 'voting/close' }]);
  for (const t of s.themes) s = play(s, ctx, [as(host), { type: 'topic/start', theme: t.id }], [as(host), { type: 'topic/note', theme: t.id, text: long }]);
  s = play(s, ctx, [as(host), { type: 'phase/advance' }], [as(host), { type: 'retro/finish', header: long }]);

  expect([s.revealed.length, s.themes.length, s.actions.length, s.previous.length]).toEqual([
    PALETTE.length * LIMITS.cardsEach, LIMITS.themes, LIMITS.actions, LIMITS.previous,
  ]);
  const frame = encode({ type: 'view', version: 1, view: project(s, host) });
  // The client drops a frame over its limit unread, and Workers caps one at 1 MiB.
  expect(parseServerMessage(frame)?.type).toBe('view');
  expect(Buffer.byteLength(frame)).toBeLessThan(1_048_576);
});
