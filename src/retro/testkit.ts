// Shared fixtures for the retro tests. Kept free of view imports like the module it tests.

import type { ColumnId } from './formats';
import { initialState } from './initial';
import { reduce } from './reduce';
import {
  OPEN_PHASES,
  type ActionId,
  type Actor,
  type CardId,
  type Ctx,
  type DraftId,
  type EventOf,
  type PlayerEventType,
  type PrevId,
  type Phase,
  type PlayerId,
  type Rejection,
  type Result,
  type RetroEvent,
  type RetroState,
  type StatementId,
  type ThemeId,
} from './types';

export const F = 'player-fay' as PlayerId;
export const A = 'player-ana' as PlayerId;
export const B = 'player-ben' as PlayerId;
export const C = 'player-cyd' as PlayerId;
export const EVERYONE = [F, A, B, C] as const;

/** One well-formed event per player event type. */
export const SAMPLE: { [K in PlayerEventType]: EventOf<K> } = {
  'card/add': { type: 'card/add', column: 'well', text: 'x' },
  'card/edit': { type: 'card/edit', card: { kind: 'draft', id: 'd' as DraftId }, text: 'x' },
  'card/delete': { type: 'card/delete', card: { kind: 'draft', id: 'd' as DraftId } },
  'cards/reveal': { type: 'cards/reveal', force: true },
  'card/assign': { type: 'card/assign', card: 'c' as CardId, theme: null },
  'theme/create': { type: 'theme/create', name: 'n', cards: ['c' as CardId, 'e' as CardId] },
  'theme/rename': { type: 'theme/rename', theme: 't' as ThemeId, name: 'n' },
  'clarify/ping': { type: 'clarify/ping', card: 'c' as CardId },
  'theme/merge': { type: 'theme/merge', from: 't' as ThemeId, into: 'u' as ThemeId },
  'mood/log': { type: 'mood/log', mood: 2 },
  'moods/close': { type: 'moods/close' },
  'health/set': { type: 'health/set', statements: [] },
  'health/score': { type: 'health/score', statement: 's' as StatementId, score: 3 },
  'health/close': { type: 'health/close' },
  'phase/advance': { type: 'phase/advance' },
  'phase/back': { type: 'phase/back' },
  'timer/set': { type: 'timer/set', durationMs: 60_000 },
  'timer/pause': { type: 'timer/pause' },
  'timer/resume': { type: 'timer/resume' },
  'timer/extend': { type: 'timer/extend', ms: 60_000 },
  'room/purpose': { type: 'room/purpose', text: 'p' },
  'room/icebreaker': { type: 'room/icebreaker', text: 'i' },
  'room/close': { type: 'room/close' },
  'agenda/set': { type: 'agenda/set', minutes: { context: 5, review: 5, gather: 10, cluster: 10, vote: 20, actions: 10 } },
  'rules/set': { type: 'rules/set', rules: { pebbles: 3, maxOnOneTheme: 3, topics: 3, topicMinutes: 6 } },
  'format/set': { type: 'format/set', format: 'starfish' },
  'previous/set': { type: 'previous/set', items: [] },
  'previous/mark': { type: 'previous/mark', id: 'p' as PrevId, status: { kind: 'done' } },
  'vote/cast': { type: 'vote/cast', theme: 't' as ThemeId },
  'vote/take': { type: 'vote/take', theme: 't' as ThemeId },
  'voting/close': { type: 'voting/close' },
  'topic/start': { type: 'topic/start', theme: 't' as ThemeId },
  'topic/extend': { type: 'topic/extend', ms: 1 },
  'topic/end': { type: 'topic/end' },
  'topic/note': { type: 'topic/note', theme: 't' as ThemeId, text: 'n' },
  'hand/raise': { type: 'hand/raise' },
  'hand/lower': { type: 'hand/lower', player: A },
  'action/draft': { type: 'action/draft', outcome: 'o' },
  'action/edit': { type: 'action/edit', id: 'a' as ActionId, patch: {} },
  'action/plant': { type: 'action/plant', id: 'a' as ActionId },
  'action/remove': { type: 'action/remove', id: 'a' as ActionId },
  'confidence/vote': { type: 'confidence/vote', action: 'a' as ActionId, score: 3 },
  'confidence/close': { type: 'confidence/close' },
  'rating/give': { type: 'rating/give', score: 4 },
  'rating/close': { type: 'rating/close' },
  'nudge/dismiss': { type: 'nudge/dismiss' },
  'next/set': { type: 'next/set', player: null },
  'next/spin': { type: 'next/spin' },
  'crystal/place': { type: 'crystal/place', card: 'c' as CardId },
  'crystal/clear': { type: 'crystal/clear' },
  'retro/finish': { type: 'retro/finish', header: '' },
  'facilitator/handover': { type: 'facilitator/handover', to: A },
  'player/remove': { type: 'player/remove', player: A },
  'authors/reveal': { type: 'authors/reveal' },
};
export const PLAYER_TYPES = Object.keys(SAMPLE) as PlayerEventType[];

export const as = (id: PlayerId): Actor => ({ kind: 'player', id });
export const ownedBy = (id: PlayerId) => ({ kind: 'player', id }) as const;
export const dueOn = (date: string) => ({ kind: 'date', date }) as const;
export const ROOM: Actor = { kind: 'room' };
export const tick = [ROOM, { type: 'room/tick' }] as const;

type Join = { readonly name: string; readonly initials: string; readonly colour: string };
/** What room() joins each player with. Palette hexes, so the plate helpers accept them. */
const JOINS: readonly (readonly [PlayerId, Join])[] = [
  [F, { name: 'Fay', initials: 'FA', colour: '#F9E08B' }],
  [A, { name: 'Ana', initials: 'AN', colour: '#F7B6C8' }],
  [B, { name: 'Ben', initials: 'BE', colour: '#A8E6C4' }],
  [C, { name: 'Cyd', initials: 'CY', colour: '#C9B8F0' }],
];
export function joined(player: PlayerId): Join {
  const j = JOINS.find(([id]) => id === player);
  if (j === undefined) throw new Error(`room() does not join ${player}`);
  return j[1];
}

/** Ctx with a settable clock, zero-padded counter ids and a seeded RNG (mulberry32). */
export type TestCtx = { now: number } & Omit<Ctx, 'now'>;
export function testCtx(seed = 1): TestCtx {
  let n = 0;
  let t = seed >>> 0;
  return {
    now: 1_000,
    ids: () => `id-${String(++n).padStart(4, '0')}`,
    random: () => {
      t = (t + 0x6d2b79f5) >>> 0;
      let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    },
  };
}

export function attempt(
  s: RetroState,
  ctx: Ctx,
  actor: Actor,
  event: RetroEvent,
): Result<RetroState, Rejection> {
  return reduce(s, event, actor, ctx);
}

/** Apply each step; throw on the first rejection so a fixture never silently stalls. */
export function play(
  s: RetroState,
  ctx: Ctx,
  ...steps: readonly (readonly [Actor, RetroEvent])[]
): RetroState {
  return steps.reduce((acc, [actor, event]) => {
    const r = reduce(acc, event, actor, ctx);
    if (!r.ok) throw new Error(`${event.type} rejected: ${JSON.stringify(r.error)}`);
    return r.value;
  }, s);
}

/** The rejection code, or 'ok'. */
export function outcome(r: Result<RetroState, Rejection>): string {
  return r.ok ? 'ok' : r.error.code;
}

/** Fay facilitates; Ana, Ben and Cyd play. Phase is context. */
export function room(ctx: Ctx): RetroState {
  return play(
    initialState(),
    ctx,
    ...JOINS.map(([player, j]) => [ROOM, { type: 'player/join', player, ...j }] as const),
    [ROOM, { type: 'facilitator/claim', player: F }],
  );
}

/** Advance (or step back) until `phase`. `done` is reached by finishing from actions. */
export function goTo(s: RetroState, ctx: Ctx, phase: Phase, facilitator: PlayerId = F): RetroState {
  if (phase === 'done') return play(goTo(s, ctx, 'actions', facilitator), ctx, [as(facilitator), { type: 'retro/finish', header: '' }]);
  const order: readonly Phase[] = OPEN_PHASES;
  let out = s;
  while (out.phase !== phase) {
    const type = order.indexOf(out.phase) < order.indexOf(phase) ? 'phase/advance' : 'phase/back';
    out = play(out, ctx, [as(facilitator), { type }]);
  }
  return out;
}

export const add = (who: PlayerId, text: string, column: ColumnId = 'well') =>
  [as(who), { type: 'card/add', column, text }] as const;

/**
 * Cluster phase with one revealed batch: Ana wrote "ana one", "ana two"; Ben wrote
 * "ben one", "ben two". Two themes, each holding two cards.
 */
export function clustered(ctx: Ctx): {
  s: RetroState;
  card: (text: string) => CardId;
  t1: ThemeId;
  t2: ThemeId;
} {
  let s = goTo(room(ctx), ctx, 'gather');
  s = play(s, ctx, add(A, 'ana one'), add(A, 'ana two'), add(B, 'ben one'), add(B, 'ben two'));
  s = play(s, ctx, [as(F), { type: 'cards/reveal', force: false }]);
  s = goTo(s, ctx, 'cluster');
  const card = (text: string): CardId => {
    const c = s.revealed.find((r) => r.text === text);
    if (c === undefined) throw new Error(`no revealed card "${text}"`);
    return c.id;
  };
  s = play(
    s,
    ctx,
    [as(A), { type: 'theme/create', name: 'First', cards: [card('ana one'), card('ben one')] }],
    [as(B), { type: 'theme/create', name: 'Second', cards: [card('ana two'), card('ben two')] }],
  );
  const [t1, t2] = s.themes;
  if (t1 === undefined || t2 === undefined) throw new Error('themes missing');
  return { s, card, t1: t1.id, t2: t2.id };
}
