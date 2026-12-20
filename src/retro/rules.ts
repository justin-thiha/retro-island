// The rule registry: one row per event type, holding who may send it, the phases
// that accept it, and the state change. reduce.ts runs the shared gates and then
// the row. UI gating (opensIn, can) reads the same table.

import { agenda, mayStart, tallies } from './agenda';
import { rulesLocked, validMinutes, validRules } from './plan';
import {
  OPEN_PHASES,
  PHASES,
  SUGGESTED_OWNER,
  type Action,
  type ActionOwner,
  type ActionId,
  type CardId,
  type CardRef,
  type Column,
  type Ctx,
  type DraftCard,
  type DraftId,
  type EventOf,
  type EventType,
  type FinishBlocker,
  type HexColour,
  type Initials,
  type Pebbles,
  type PendingSnapshot,
  type Phase,
  type PlayerActor,
  type PlayerEventType,
  type PlayerId,
  type PrevId,
  type PrevStatus,
  type Rejection,
  type Result,
  type RetroState,
  type RoomActor,
  type RoomEventType,
  type ThemeId,
  type Timer,
  type VoteRules,
} from './types';

export const LIMITS = {
  players: 16,
  revealMinCards: 3,
  revealMinAuthors: 2,
  moodHistogramMin: 3,
  cardText: 140,
  shortText: 40,
  longText: 280,
  initialsMin: 2,
  initialsMax: 3,
  /** D5 amendment: pending counts step at most this often, plus at each reveal. */
  pendingStepMs: 30_000,
  previous: 12,
  previousLine: 160,
} as const;

/**
 * NFC, trimmed, uppercased; then 2 or 3 code points, each a letter or digit.
 * The wire, the join screen and the rule all run this one function.
 */
export function parseInitials(raw: string): Initials | null {
  const t = raw.normalize('NFC').trim().toUpperCase();
  const n = [...t].length;
  return n >= LIMITS.initialsMin && n <= LIMITS.initialsMax && /^[\p{L}\p{N}]+$/u.test(t) ? (t as Initials) : null;
}

/** One letter or digit from each of up to three words, else the first two of one word, or null when that would not parse. */
export function guessInitials(name: string): Initials | null {
  const words = name.normalize('NFC').match(/[\p{L}\p{N}]+/gu) ?? [];
  const [first] = words;
  if (first === undefined) return null;
  return parseInitials(words.length === 1 ? [...first].slice(0, 2).join('') : words.slice(0, 3).map((w) => [...w][0]).join(''));
}

/** For a player who never chose initials: guessed from the name, else a fixed placeholder. Never from a PlayerId. */
export const FALLBACK_INITIALS = 'XX' as Initials;
export const initialsFromName = (name: string): Initials => guessInitials(name) ?? FALLBACK_INITIALS;

/** '#rrggbb' in either case, returned uppercase; anything else null. */
export function parseHexColour(raw: string): HexColour | null {
  return /^#[0-9a-f]{6}$/i.test(raw) ? (raw.toUpperCase() as HexColour) : null;
}

function snapshotPending(drafts: readonly DraftCard[], now: number): PendingSnapshot {
  const byAuthor: Record<PlayerId, Record<Column, number>> = {};
  for (const d of drafts) {
    const row = (byAuthor[d.author] ??= { well: 0, improve: 0, ask: 0 });
    row[d.column] += 1;
  }
  return { at: now, byAuthor };
}

/** Card writes stay open through clustering (D10). */
const CARD_WRITE: readonly Phase[] = ['gather', 'cluster'];

export type Who<K extends EventType> = K extends RoomEventType ? 'room' : 'anyone' | 'facilitator';
export type ActorFor<K extends EventType> = K extends RoomEventType ? RoomActor : PlayerActor;

export interface Rule<K extends EventType> {
  readonly who: Who<K>;
  /** Every row names its phases, so read-only `done` is a property of the table: only OPEN rows exclude it. */
  readonly phases: readonly Phase[];
  readonly run: (
    s: RetroState,
    e: EventOf<K>,
    actor: ActorFor<K>,
    ctx: Ctx,
  ) => Result<RetroState, Rejection>;
}

/** Mapped over every EventType: adding an event without a rule fails to compile. */
export type Rules = { readonly [K in EventType]: Rule<K> };

type Out = Result<RetroState, Rejection>;
const ok = (value: RetroState): Out => ({ ok: true, value });
const no = (error: Rejection): { readonly ok: false; readonly error: Rejection } => ({
  ok: false,
  error,
});

/** Trimmed text within bounds, counted in code points like the wire and parseInitials, or null. */
function clean(text: string, min: 0 | 1, max: number): string | null {
  const t = text.trim();
  const n = [...t].length;
  return n >= min && n <= max ? t : null;
}

export const DATE = /^\d{4}-\d{2}-\d{2}$/;

const newId = {
  draft: (ctx: Ctx) => ctx.ids() as DraftId,
  card: (ctx: Ctx) => ctx.ids() as CardId,
  theme: (ctx: Ctx) => ctx.ids() as ThemeId,
  prev: (ctx: Ctx) => ctx.ids() as PrevId,
  action: (ctx: Ctx) => ctx.ids() as ActionId,
};

function isMember(s: RetroState, id: PlayerId): boolean {
  return s.players.some((p) => p.id === id && p.status !== 'removed');
}
function isPresent(s: RetroState, id: PlayerId): boolean {
  return s.players.some((p) => p.id === id && p.status === 'present');
}

/** A planted flag's owner must be in the room, unless it is the suggested owner carried from last retro. */
function ownerHere(s: RetroState, owner: ActionOwner): boolean {
  return owner === SUGGESTED_OWNER || isPresent(s, owner);
}

const OPEN: readonly Phase[] = OPEN_PHASES;

/** The next trail phase. Never `done`, which only retro/finish enters. */
export function nextPhase(p: Phase): Phase | null {
  const i = OPEN.indexOf(p);
  return i < 0 ? null : (OPEN[i + 1] ?? null);
}
export function prevPhase(p: Phase): Phase | null {
  const i = OPEN.indexOf(p);
  return i < 0 ? null : (OPEN[i - 1] ?? null);
}

/** A phase's timer before it starts: its agenda minutes from the plan. `done` has no timer to run. */
const idleFor = (s: RetroState, p: Phase): Timer => ({ kind: 'idle', durationMs: p === 'done' ? 0 : s.plan.minutes[p] * 60_000 });

/** Rules before the vote: once a pebble is down or voting has closed, a change would move someone's pebbles. */
const RULES_OPEN: readonly Phase[] = ['context', 'review', 'gather', 'cluster'];

/**
 * rules/set would pass its phase and its lock. Constant through the vote phase, so a cast
 * pebble never changes anyone's view but the voter's. Besides a phase change it flips only
 * when cluster prunes a theme holding every pebble down (see PlayerView.rulesOpen).
 */
export const rulesOpen = (s: RetroState): boolean => RULES_OPEN.includes(s.phase) && !rulesLocked(s);

/**
 * A topic belongs to the vote phase: leaving the phase (either way, or by finishing)
 * ends it as topic/end would, so it counts as discussed and its clock stops.
 */
function endTopic(s: RetroState): RetroState {
  return s.topic === null ? s : { ...s, topic: null, discussed: [...new Set([...s.discussed, s.topic.theme])] };
}

/** Fisher-Yates using the injected RNG. Returns a new array. */
export function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const a = out[i] as T;
    out[i] = out[j] as T;
    out[j] = a;
  }
  return out;
}

/**
 * Edit or delete one of the actor's own cards. One rejection for unknown and not-yours.
 * Revealed cards lock for everyone until authors are revealed. The lock is checked before
 * the card or its author, so the answer says nothing about either (D5).
 */
function onOwnCard(
  s: RetroState,
  ref: CardRef,
  me: PlayerId,
  onDraft: (index: number) => RetroState,
  onRevealed: (index: number, id: CardId) => RetroState,
): Out {
  if (ref.kind === 'draft') {
    const i = s.drafts.findIndex((d) => d.id === ref.id && d.author === me);
    return i < 0 ? no({ code: 'no-such-card' }) : ok(onDraft(i));
  }
  if (!s.authorsRevealed) return no({ code: 'card-locked' });
  const i = s.revealed.findIndex((c) => c.id === ref.id);
  return i < 0 || s.authorship[ref.id] !== me ? no({ code: 'no-such-card' }) : ok(onRevealed(i, ref.id));
}

function without<V>(record: Readonly<Record<CardId, V>>, key: CardId): Record<CardId, V> {
  const { [key]: _gone, ...rest } = record;
  return rest;
}

/** Fields an action still lacks before it can be planted. The board reads it too. */
export function missingForPlant(a: {
  outcome: string;
  owner: ActionOwner | null;
  due: string | null;
}): ('outcome' | 'owner' | 'due')[] {
  const missing: ('outcome' | 'owner' | 'due')[] = [];
  if (a.outcome.trim() === '') missing.push('outcome');
  if (a.owner === null) missing.push('owner');
  if (a.due === null) missing.push('due');
  return missing;
}

/** What still keeps the retro from finishing: every draft action. The rule and the dock both read it. */
export function finishBlockers(s: { readonly actions: readonly Action[] }): FinishBlocker[] {
  return s.actions
    .filter((a) => a.stage === 'draft')
    .map((a) => ({ action: a.id, missing: missingForPlant(a) }));
}

/** Why one more pebble on `theme` breaks the rules, or null when it fits. */
function overCap(list: Pebbles, theme: ThemeId, rules: VoteRules): 'pebbles-spent' | 'theme-capped' | null {
  if (list.length >= rules.pebbles) return 'pebbles-spent';
  return list.filter((t) => t === theme).length >= rules.maxOnOneTheme ? 'theme-capped' : null;
}

/** Keeps pebbles in order while each still fits, so a merge never leaves a list over the cap. */
function fitPebbles(list: readonly ThemeId[], rules: VoteRules): Pebbles {
  return list.reduce<Pebbles>((kept, t) => (overCap(kept, t, rules) === null ? [...kept, t] : kept), []);
}

/**
 * Removes a theme and moves everything that names it to `into`: its cards,
 * pebbles, discussed entry and topic. With `into` null they are dropped (and its
 * cards, if any, go loose).
 */
function dropTheme(s: RetroState, id: ThemeId, into: ThemeId | null): RetroState {
  const swap = (t: ThemeId): ThemeId[] => (t !== id ? [t] : into === null ? [] : [into]);
  const votes: Record<PlayerId, Pebbles> = {};
  for (const [player, list] of Object.entries(s.votes) as [PlayerId, Pebbles][]) {
    votes[player] = fitPebbles(list.flatMap(swap), s.rules);
  }
  const topic = s.topic?.theme !== id ? s.topic : into === null ? null : { ...s.topic, theme: into };
  return {
    ...s,
    themes: s.themes.filter((t) => t.id !== id),
    revealed: s.revealed.map((c) => (c.theme === id ? { ...c, theme: into } : c)),
    votes,
    discussed: [...new Set(s.discussed.flatMap(swap))],
    topic,
  };
}

/** A theme with no cards left is removed. A one-card theme stays. */
function pruneEmpty(s: RetroState): RetroState {
  const used = new Set(s.revealed.map((c) => c.theme));
  return s.themes.filter((t) => !used.has(t.id)).reduce((acc, t) => dropTheme(acc, t.id, null), s);
}

const hasTheme = (s: RetroState, id: ThemeId) => s.themes.some((t) => t.id === id);

function replaceAt<T>(list: readonly T[], i: number, item: T): T[] {
  return list.map((x, j) => (j === i ? item : x));
}

export const RULES: Rules = {
  'card/add': {
    who: 'anyone',
    phases: CARD_WRITE,
    run: (s, e, by, ctx) => {
      const text = clean(e.text, 1, LIMITS.cardText);
      if (text === null) return no({ code: 'invalid-text' });
      const draft = { id: newId.draft(ctx), author: by.id, column: e.column, text };
      return ok({ ...s, drafts: [...s.drafts, draft] });
    },
  },
  'card/edit': {
    who: 'anyone',
    phases: CARD_WRITE,
    run: (s, e, by) => {
      const text = clean(e.text, 1, LIMITS.cardText);
      if (text === null) return no({ code: 'invalid-text' });
      return onOwnCard(
        s,
        e.card,
        by.id,
        (i) => ({ ...s, drafts: s.drafts.map((d, j) => (j === i ? { ...d, text } : d)) }),
        (i) => ({ ...s, revealed: s.revealed.map((c, j) => (j === i ? { ...c, text } : c)) }),
      );
    },
  },
  'card/delete': {
    who: 'anyone',
    phases: CARD_WRITE,
    run: (s, e, by) =>
      onOwnCard(
        s,
        e.card,
        by.id,
        (i) => ({ ...s, drafts: s.drafts.filter((_, j) => j !== i) }),
        (i, id) =>
          pruneEmpty({
            ...s,
            revealed: s.revealed.filter((_, j) => j !== i),
            authorship: without(s.authorship, id),
            crystal: s.crystal === id ? null : s.crystal,
          }),
      ),
  },
  'cards/reveal': {
    who: 'facilitator',
    phases: CARD_WRITE,
    run: (s, e, _by, ctx) => {
      const authors = new Set(s.drafts.map((d) => d.author)).size;
      // Unforced, zero drafts answers like too few: a distinct code would tell the facilitator live whether anyone is writing (D5).
      if (
        !e.force &&
        (s.drafts.length < LIMITS.revealMinCards || authors < LIMITS.revealMinAuthors)
      ) {
        return no({ code: 'batch-too-small' });
      }
      if (s.drafts.length === 0) return no({ code: 'nothing-to-reveal' });
      // Shuffle before minting, so even sequential ids follow the shuffled order.
      const order = shuffle(s.drafts, ctx.random);
      const batch = s.batches + 1;
      const minted = order.map((d) => ({ draft: d, id: newId.card(ctx) }));
      const authorship = { ...s.authorship };
      for (const m of minted) authorship[m.id] = m.draft.author;
      return ok({
        ...s,
        drafts: [],
        revealed: [
          ...s.revealed,
          ...minted.map((m) => ({
            id: m.id,
            batch,
            column: m.draft.column,
            text: m.draft.text,
            theme: null,
          })),
        ],
        authorship,
        batches: batch,
        pendingSnapshot: snapshotPending([], ctx.now),
      });
    },
  },

  'theme/create': {
    who: 'anyone',
    phases: ['cluster'],
    run: (s, e, _by, ctx) => {
      const name = clean(e.name, 1, LIMITS.shortText);
      if (name === null) return no({ code: 'invalid-text' });
      const cards: readonly CardId[] = e.cards;
      if (new Set(cards).size !== cards.length || !cards.every((id) => s.revealed.some((c) => c.id === id))) {
        return no({ code: 'no-such-card' });
      }
      const id = newId.theme(ctx);
      return ok(
        pruneEmpty({
          ...s,
          themes: [...s.themes, { id, name }],
          revealed: s.revealed.map((c) => (cards.includes(c.id) ? { ...c, theme: id } : c)),
        }),
      );
    },
  },
  'theme/rename': {
    who: 'anyone',
    phases: ['cluster'],
    run: (s, e) => {
      const name = clean(e.name, 1, LIMITS.shortText);
      if (name === null) return no({ code: 'invalid-text' });
      if (!hasTheme(s, e.theme)) return no({ code: 'no-such-theme' });
      return ok({ ...s, themes: s.themes.map((t) => (t.id === e.theme ? { ...t, name } : t)) });
    },
  },
  'theme/merge': {
    who: 'anyone',
    phases: ['cluster'],
    run: (s, e) =>
      e.from === e.into || !hasTheme(s, e.from) || !hasTheme(s, e.into)
        ? no({ code: 'no-such-theme' })
        : ok(dropTheme(s, e.from, e.into)),
  },
  'card/assign': {
    who: 'anyone',
    phases: ['cluster'],
    run: (s, e) => {
      if (!s.revealed.some((c) => c.id === e.card)) return no({ code: 'no-such-card' });
      if (e.theme !== null && !hasTheme(s, e.theme)) return no({ code: 'no-such-theme' });
      return ok(
        pruneEmpty({
          ...s,
          revealed: s.revealed.map((c) => (c.id === e.card ? { ...c, theme: e.theme } : c)),
        }),
      );
    },
  },
  'clarify/ping': {
    who: 'anyone',
    phases: ['cluster', 'vote'],
    run: (s, e) => (s.revealed.some((c) => c.id === e.card) ? ok(s) : no({ code: 'no-such-card' })),
  },

  'mood/log': {
    who: 'anyone',
    phases: ['context'],
    run: (s, e, by) =>
      s.moodsClosed
        ? no({ code: 'moods-closed' })
        : ok({ ...s, moods: { ...s.moods, [by.id]: e.mood } }),
  },
  'moods/close': {
    who: 'facilitator',
    phases: ['context'],
    run: (s) => ok({ ...s, moodsClosed: true }),
  },
  'room/purpose': {
    who: 'facilitator',
    phases: OPEN,
    run: (s, e) => {
      const text = clean(e.text, 0, LIMITS.longText);
      return text === null ? no({ code: 'invalid-text' }) : ok({ ...s, purpose: text });
    },
  },
  'room/icebreaker': {
    who: 'facilitator',
    phases: OPEN,
    run: (s, e) => {
      const text = clean(e.text, 0, LIMITS.longText);
      return text === null ? no({ code: 'invalid-text' }) : ok({ ...s, icebreaker: text });
    },
  },
  'room/close': {
    who: 'facilitator',
    phases: PHASES,
    run: (s) => ok({ ...s, closed: true }),
  },
  'agenda/set': {
    who: 'facilitator',
    phases: OPEN,
    run: (s, e) => {
      if (!validMinutes(e.minutes)) return no({ code: 'invalid-duration' });
      const minutes = Object.fromEntries(OPEN_PHASES.map((p) => [p, e.minutes[p]])) as RetroState['plan']['minutes'];
      const next = { ...s, plan: { minutes } };
      // A timer nobody has started follows the plan; a running or paused one is the facilitator's.
      return ok(s.timer.kind === 'idle' ? { ...next, timer: idleFor(next, s.phase) } : next);
    },
  },
  'rules/set': {
    who: 'facilitator',
    phases: RULES_OPEN,
    run: (s, e) => {
      if (rulesLocked(s)) return no({ code: 'rules-locked' });
      if (!validRules(e.rules)) return no({ code: 'invalid-rules' });
      const { pebbles, maxOnOneTheme, topics, topicMinutes } = e.rules;
      return ok({ ...s, rules: { pebbles, maxOnOneTheme, topics, topicMinutes } });
    },
  },

  'phase/advance': {
    who: 'facilitator',
    phases: OPEN,
    run: (s, _e, _by, ctx) => {
      const next = nextPhase(s.phase);
      if (next === null) return no({ code: 'no-next-phase' });
      const leavingContext = s.phase === 'context';
      return ok({
        ...endTopic(s),
        phase: next,
        timer: idleFor(s, next),
        moodsClosed: s.moodsClosed || leavingContext,
        startedAt: s.startedAt ?? (leavingContext ? ctx.now : null),
      });
    },
  },
  'phase/back': {
    who: 'facilitator',
    phases: OPEN,
    run: (s) => {
      const prev = prevPhase(s.phase);
      return prev === null
        ? no({ code: 'no-previous-phase' })
        : ok({ ...endTopic(s), phase: prev, timer: idleFor(s, prev) });
    },
  },
  'timer/set': {
    who: 'facilitator',
    phases: OPEN,
    run: (s, e) =>
      Number.isInteger(e.durationMs) && e.durationMs > 0
        ? ok({ ...s, timer: { kind: 'idle', durationMs: e.durationMs } })
        : no({ code: 'invalid-duration' }),
  },
  'timer/pause': {
    who: 'facilitator',
    phases: OPEN,
    run: (s, _e, _by, ctx) => {
      const t = s.timer;
      if (t.kind !== 'running') return no({ code: 'timer-state' });
      const remainingMs = Math.max(0, t.endsAt - ctx.now);
      return ok({ ...s, timer: { kind: 'paused', durationMs: t.durationMs, remainingMs } });
    },
  },
  'timer/resume': {
    who: 'facilitator',
    phases: OPEN,
    run: (s, _e, _by, ctx) => {
      const t = s.timer;
      if (t.kind === 'running') return no({ code: 'timer-state' });
      const left = t.kind === 'paused' ? t.remainingMs : t.durationMs;
      return ok({
        ...s,
        timer: { kind: 'running', durationMs: t.durationMs, endsAt: ctx.now + left },
      });
    },
  },
  'timer/extend': {
    who: 'facilitator',
    phases: OPEN,
    run: (s, e) => {
      if (!Number.isInteger(e.ms) || e.ms <= 0) return no({ code: 'invalid-duration' });
      const t = s.timer;
      const durationMs = t.durationMs + e.ms;
      const timer: Timer =
        t.kind === 'running'
          ? { ...t, durationMs, endsAt: t.endsAt + e.ms }
          : t.kind === 'paused'
            ? { ...t, durationMs, remainingMs: t.remainingMs + e.ms }
            : { ...t, durationMs };
      return ok({ ...s, timer });
    },
  },

  'previous/set': {
    who: 'facilitator',
    phases: ['context', 'review'],
    run: (s, e, _by, ctx) => {
      if (e.items.length > LIMITS.previous) return no({ code: 'too-many-previous' });
      const items = [];
      for (const item of e.items) {
        const text = clean(item.text, 1, LIMITS.longText);
        const ownerHint = clean(item.ownerHint, 0, LIMITS.longText);
        const due = clean(item.due, 0, LIMITS.longText);
        if (text === null || ownerHint === null || due === null) {
          return no({ code: 'invalid-text' });
        }
        items.push({ id: newId.prev(ctx), text, ownerHint, due, status: { kind: 'open' as const } });
      }
      // Drafts carried from the replaced list would point at ids that no longer exist.
      const actions = s.actions.filter((a) => a.stage === 'planted' || a.from === null);
      return ok({ ...s, previous: items, actions });
    },
  },
  'previous/mark': {
    who: 'anyone',
    phases: ['review'],
    run: (s, e, _by, ctx) => {
      const prev = s.previous.find((p) => p.id === e.id);
      if (prev === undefined) return no({ code: 'no-such-previous' });
      let status: PrevStatus = e.status;
      // What a carried or rescoped mark hands to its draft action. The owner stays
      // null until someone at the summit picks a player in the room or the hint itself.
      let draft: { outcome: string; ownerHint: string; due: string | null; dueHint: string } | null = null;
      if (e.status.kind === 'rescoped') {
        const outcome = clean(e.status.outcome, 1, LIMITS.longText);
        const ownerHint = clean(e.status.ownerHint, 0, LIMITS.longText);
        if (outcome === null || ownerHint === null) return no({ code: 'invalid-text' });
        const due = e.status.due;
        if (due !== null && !DATE.test(due)) return no({ code: 'invalid-date' });
        status = { kind: 'rescoped', outcome, ownerHint, due };
        draft = { outcome, ownerHint, due, dueHint: '' };
      } else if (e.status.kind === 'carried') {
        // A due that is not a date ("next sprint") cannot plant, so it rides along as text.
        const dated = DATE.test(prev.due);
        draft = { outcome: prev.text, ownerHint: prev.ownerHint, due: dated ? prev.due : null, dueHint: dated ? '' : prev.due };
      }
      const previous = s.previous.map((p) => (p.id === e.id ? { ...p, status } : p));
      const i = s.actions.findIndex((a) => a.from === e.id);
      const existing = s.actions[i];
      let actions: readonly Action[] = s.actions;
      if (draft !== null) {
        actions =
          existing === undefined
            ? [...s.actions, { id: newId.action(ctx), stage: 'draft', owner: null, link: '', from: e.id, ...draft }]
            : existing.stage === 'draft'
              ? replaceAt(s.actions, i, { ...existing, ...draft })
              : s.actions;
      } else if (existing?.stage === 'draft') {
        actions = s.actions.filter((_, j) => j !== i);
      }
      return ok({ ...s, previous, actions });
    },
  },

  'vote/cast': {
    who: 'anyone',
    phases: ['vote'],
    run: (s, e, by) => {
      if (s.votingClosed) return no({ code: 'voting-closed' });
      if (!s.themes.some((t) => t.id === e.theme)) return no({ code: 'no-such-theme' });
      const mine = s.votes[by.id] ?? [];
      const refused = overCap(mine, e.theme, s.rules);
      if (refused !== null) return no({ code: refused });
      return ok({ ...s, votes: { ...s.votes, [by.id]: [...mine, e.theme] } });
    },
  },
  'vote/take': {
    who: 'anyone',
    phases: ['vote'],
    run: (s, e, by) => {
      if (s.votingClosed) return no({ code: 'voting-closed' });
      const mine = s.votes[by.id] ?? [];
      const i = mine.indexOf(e.theme);
      if (i < 0) return no({ code: 'no-pebble-there' });
      return ok({ ...s, votes: { ...s.votes, [by.id]: mine.filter((_, j) => j !== i) } });
    },
  },
  'voting/close': {
    who: 'facilitator',
    phases: ['vote'],
    run: (s) => ok({ ...s, votingClosed: true }),
  },
  'topic/start': {
    who: 'facilitator',
    phases: ['vote'],
    run: (s, e, _by, ctx) => {
      if (!s.votingClosed) return no({ code: 'voting-open' });
      if (!s.themes.some((t) => t.id === e.theme)) return no({ code: 'no-such-theme' });
      const started = s.topic === null ? s.discussed : [...s.discussed, s.topic.theme];
      if (!mayStart(agenda(s.themes, tallies(s.themes, s.votes), s.rules.topics), e.theme, started)) {
        return no({ code: 'not-on-agenda' });
      }
      return ok({
        ...s,
        discussed: [...new Set(started)],
        topic: {
          theme: e.theme,
          endsAt: ctx.now + s.rules.topicMinutes * 60_000,
          durationMs: s.rules.topicMinutes * 60_000,
        },
      });
    },
  },
  'topic/extend': {
    who: 'facilitator',
    phases: ['vote'],
    run: (s, e) => {
      if (s.topic === null) return no({ code: 'no-topic' });
      if (!Number.isInteger(e.ms) || e.ms <= 0) return no({ code: 'invalid-duration' });
      const t = s.topic;
      return ok({ ...s, topic: { ...t, endsAt: t.endsAt + e.ms, durationMs: t.durationMs + e.ms } });
    },
  },
  'topic/end': {
    who: 'facilitator',
    phases: ['vote'],
    run: (s) => (s.topic === null ? no({ code: 'no-topic' }) : ok(endTopic(s))),
  },

  'action/draft': {
    who: 'anyone',
    phases: ['actions'],
    run: (s, e, _by, ctx) => {
      const outcome = clean(e.outcome, 0, LIMITS.longText);
      if (outcome === null) return no({ code: 'invalid-text' });
      const draft: Action = {
        id: newId.action(ctx),
        stage: 'draft',
        outcome,
        owner: null,
        due: null,
        link: '',
        from: null,
        ownerHint: '',
        dueHint: '',
      };
      return ok({ ...s, actions: [...s.actions, draft] });
    },
  },
  'action/edit': {
    who: 'anyone',
    phases: ['actions'],
    run: (s, e) => {
      const i = s.actions.findIndex((a) => a.id === e.id);
      const a = s.actions[i];
      if (a === undefined) return no({ code: 'no-such-action' });
      const p = e.patch;
      const outcome = p.outcome === undefined ? a.outcome : clean(p.outcome, 0, LIMITS.longText);
      const link = p.link === undefined ? a.link : clean(p.link, 0, LIMITS.longText);
      if (outcome === null || link === null) return no({ code: 'invalid-text' });
      const owner = p.owner === undefined ? a.owner : p.owner;
      if (owner === SUGGESTED_OWNER ? a.ownerHint === '' : owner !== null && !isMember(s, owner)) {
        return no({ code: 'no-such-player' });
      }
      const due = p.due === undefined ? a.due : p.due;
      if (due !== null && !DATE.test(due)) return no({ code: 'invalid-date' });
      if (a.stage === 'draft') {
        return ok({ ...s, actions: replaceAt(s.actions, i, { ...a, outcome, link, owner, due }) });
      }
      const missing = missingForPlant({ outcome, owner, due });
      if (owner === null || due === null || missing.length > 0) {
        return no({ code: 'not-plantable', missing });
      }
      if (!ownerHere(s, owner)) return no({ code: 'owner-not-present' });
      const progress = p.progress ?? a.progress;
      return ok({
        ...s,
        actions: replaceAt(s.actions, i, { ...a, outcome, link, owner, due, progress }),
      });
    },
  },
  'action/plant': {
    who: 'anyone',
    phases: ['actions'],
    run: (s, e) => {
      const i = s.actions.findIndex((a) => a.id === e.id);
      const a = s.actions[i];
      if (a === undefined) return no({ code: 'no-such-action' });
      if (a.stage === 'planted') return ok(s);
      const missing = missingForPlant(a);
      if (a.owner === null || a.due === null || missing.length > 0) {
        return no({ code: 'not-plantable', missing });
      }
      if (!ownerHere(s, a.owner)) return no({ code: 'owner-not-present' });
      const planted: Action = {
        id: a.id,
        stage: 'planted',
        outcome: a.outcome,
        owner: a.owner,
        due: a.due,
        link: a.link,
        from: a.from,
        ownerHint: a.ownerHint,
        dueHint: a.dueHint,
        progress: e.progress ?? 'not started',
      };
      return ok({ ...s, actions: replaceAt(s.actions, i, planted) });
    },
  },
  'action/remove': {
    who: 'anyone',
    phases: ['actions'],
    run: (s, e) =>
      s.actions.some((a) => a.id === e.id)
        ? ok({ ...s, actions: s.actions.filter((a) => a.id !== e.id) })
        : no({ code: 'no-such-action' }),
  },

  'crystal/place': {
    who: 'anyone',
    phases: OPEN,
    run: (s, e) =>
      s.revealed.some((c) => c.id === e.card)
        ? ok({ ...s, crystal: e.card })
        : no({ code: 'no-such-card' }),
  },
  'crystal/clear': {
    who: 'anyone',
    phases: OPEN,
    run: (s) => ok({ ...s, crystal: null }),
  },

  'next/set': {
    who: 'facilitator',
    phases: ['actions'],
    run: (s, e, by) => {
      if (e.player === null) return ok({ ...s, nextFacilitator: null });
      if (e.player === by.id) return no({ code: 'self-target' });
      if (!isMember(s, e.player)) return no({ code: 'no-such-player' });
      return ok({ ...s, nextFacilitator: e.player });
    },
  },
  'next/spin': {
    who: 'facilitator',
    phases: ['actions'],
    run: (s, _e, _by, ctx) => {
      const pool = s.players.filter((p) => p.status === 'present' && p.id !== s.facilitator);
      const pick = pool[Math.floor(ctx.random() * pool.length)];
      return pick === undefined
        ? no({ code: 'nobody-to-pick' })
        : ok({ ...s, nextFacilitator: pick.id });
    },
  },
  'retro/finish': {
    who: 'facilitator',
    phases: ['actions'],
    run: (s, e, _by, ctx) => {
      const header = clean(e.header, 0, LIMITS.longText);
      if (header === null) return no({ code: 'invalid-text' });
      const blockers = finishBlockers(s);
      if (blockers.length > 0) return no({ code: 'not-finishable', blockers });
      return ok({ ...endTopic(s), phase: 'done', timer: idleFor(s, 'done'), finish: { at: ctx.now, header } });
    },
  },
  'facilitator/handover': {
    who: 'facilitator',
    phases: OPEN,
    run: (s, e, by) => {
      if (e.to === by.id) return no({ code: 'self-target' });
      if (!isPresent(s, e.to)) return no({ code: 'no-such-player' });
      return ok({ ...s, facilitator: e.to });
    },
  },
  'player/remove': {
    who: 'facilitator',
    phases: OPEN,
    run: (s, e, by) => {
      if (e.player === by.id) return no({ code: 'self-target' });
      if (!isMember(s, e.player)) return no({ code: 'no-such-player' });
      // Their cards, moods and votes stay: deleting them would change a public
      // count, histogram or tally and so name the removed player.
      return ok({
        ...s,
        players: s.players.map((p) => (p.id === e.player ? { ...p, status: 'removed' } : p)),
        nextFacilitator: s.nextFacilitator === e.player ? null : s.nextFacilitator,
      });
    },
  },
  'player/join': {
    who: 'room',
    phases: PHASES,
    run: (s, e) => {
      const existing = s.players.find((p) => p.id === e.player);
      if (existing?.status === 'removed') return no({ code: 'removed' });
      if (existing !== undefined) {
        return ok({
          ...s,
          players: s.players.map((p) => (p.id === e.player ? { ...p, status: 'present' } : p)),
        });
      }
      const name = clean(e.name, 1, LIMITS.shortText);
      const initials = parseInitials(e.initials);
      const colour = parseHexColour(e.colour);
      if (name === null || initials === null || colour === null) return no({ code: 'invalid-text' });
      const active = s.players.filter((p) => p.status !== 'removed');
      if (active.length >= LIMITS.players) return no({ code: 'room-full' });
      // Every row, removed included: a reused colour would put a removed author's plate on a newcomer.
      if (s.players.some((p) => p.colour === colour)) return no({ code: 'colour-taken' });
      return ok({
        ...s,
        players: [...s.players, { id: e.player, name, initials, colour, status: 'present' }],
      });
    },
  },
  'authors/reveal': {
    who: 'facilitator',
    phases: OPEN,
    run: (s) => {
      if (s.batches === 0) return no({ code: 'no-batch-yet' });
      return s.authorsRevealed ? ok(s) : ok({ ...s, authorsRevealed: true });
    },
  },
  'room/tick': {
    who: 'room',
    phases: PHASES,
    // A due tick moves `at` even when no count changed. Moving it only on change
    // would surface a draft written after a quiet spell on the very next tick.
    run: (s, _e, _by, ctx) => {
      const at = s.pendingSnapshot.at;
      if (at !== null && ctx.now - at < LIMITS.pendingStepMs) return ok(s);
      return ok({ ...s, pendingSnapshot: snapshotPending(s.drafts, ctx.now) });
    },
  },
  'player/presence': {
    who: 'room',
    phases: PHASES,
    run: (s, e) => {
      const existing = s.players.find((p) => p.id === e.player);
      if (existing === undefined) return no({ code: 'no-such-player' });
      if (existing.status === 'removed') return no({ code: 'removed' });
      const status = e.present ? 'present' : 'away';
      return ok({
        ...s,
        players: s.players.map((p) => (p.id === e.player ? { ...p, status } : p)),
      });
    },
  },
  'facilitator/claim': {
    who: 'room',
    phases: PHASES,
    run: (s, e) =>
      isMember(s, e.player)
        ? ok({ ...s, facilitator: e.player })
        : no({ code: 'no-such-player' }),
  },
};

/** Phases in which `type` is accepted, for "opens at the stacking ground" copy (D10). */
export function opensIn(type: EventType): readonly Phase[] {
  return RULES[type].phases;
}

export type Can =
  | { readonly ok: true }
  | { readonly ok: false; readonly why: 'not-facilitator' }
  | { readonly ok: false; readonly why: 'wrong-phase'; readonly opensIn: readonly Phase[] };

/**
 * Whether the viewer's client should offer `type` now. Reads only a PlayerView's
 * role and phase, so the client needs no full state. Advisory: reduce stays the authority.
 */
export function can(
  view: { readonly you: { readonly isFacilitator: boolean }; readonly phase: Phase },
  type: PlayerEventType,
): Can {
  const rule = RULES[type];
  if (rule.who === 'facilitator' && !view.you.isFacilitator) {
    return { ok: false, why: 'not-facilitator' };
  }
  if (!rule.phases.includes(view.phase)) {
    return { ok: false, why: 'wrong-phase', opensIn: rule.phases };
  }
  return { ok: true };
}
