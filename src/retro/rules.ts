// The rule registry: one row per event type, holding who may send it, the phases
// that accept it, and the state change. reduce.ts runs the shared gates and then
// the row. UI gating (opensIn, can) reads the same table.

import { emptyCounts, formatOf, type Format } from './formats';
import { parseStatements } from './health';
import { DATE, dueFromText, ownerFromText, ownerIn } from './ownerDue';
import { rulesLocked, validMinutes, validRules } from './plan';
import {
  OPEN_PHASES,
  PHASES,
  type Action,
  type ActionDue,
  type ActionPatch,
  type ActionOwner,
  type ActionId,
  type Actor,
  type CardId,
  type CardRef,
  type Ctx,
  type DraftCard,
  type DraftId,
  type EventOf,
  type EventType,
  type HexColour,
  type Initials,
  type Insight,
  type OpenPhase,
  type Pebbles,
  type PendingSnapshot,
  type Phase,
  type PlantedTodo,
  type PlayerActor,
  type PlayerEventType,
  type PlayerId,
  type PreviousAction,
  type PrevId,
  type PrevStatus,
  type Progress,
  type Rejection,
  type Result,
  type RetroState,
  type RoomActor,
  type RoomEventType,
  type StatementId,
  type ThemeId,
  type Timer,
  type Todo,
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
  /** With these three, a full room's view fits the 1 MiB frame whatever anyone types (caps.test.ts). Cards are per writer, face down and revealed together. */
  cardsEach: 30,
  themes: 40,
  actions: 40,
  /** The highest age an item carries: its line holds three digits. */
  waited: 999,
} as const;

/** What one event may not grow past its limit. `size` counts it as the actor sees it. */
interface Cap {
  readonly max: number;
  readonly code: 'too-many-cards' | 'too-many-themes' | 'too-many-actions' | 'too-many-previous';
  readonly size: (s: RetroState, actor: Actor) => number;
}

/**
 * Cards are counted for their writer, never for the room: a room total would refuse someone because of
 * cards others have not revealed, and so tell them how many there are (D5). A reveal turns a writer's
 * drafts into as many revealed cards, so it can never be refused here.
 */
const CAPS: readonly Cap[] = [
  { max: LIMITS.cardsEach, code: 'too-many-cards', size: (s, actor) => (actor.kind === 'player' ? cardsBy(s, actor.id) : 0) },
  { max: LIMITS.themes, code: 'too-many-themes', size: (s) => s.themes.length },
  { max: LIMITS.actions, code: 'too-many-actions', size: (s) => s.actions.length },
  { max: LIMITS.previous, code: 'too-many-previous', size: (s) => s.previous.length },
];

const cardsBy = (s: RetroState, id: PlayerId): number =>
  s.drafts.filter((d) => d.author === id).length + Object.values(s.authorship).filter((a) => a === id).length;

/**
 * Why `after` holds too much, or null. Only growth is refused, so a room saved over a cap still
 * loads, still takes every other event, and can always be cut back.
 */
export function overfull(before: RetroState, after: RetroState, actor: Actor): Rejection | null {
  const cap = CAPS.find((c) => c.size(after, actor) > c.max && c.size(after, actor) > c.size(before, actor));
  return cap === undefined ? null : { code: cap.code };
}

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

export function snapshotPending(format: Format, drafts: readonly DraftCard[], now: number): PendingSnapshot {
  const byAuthor: Record<PlayerId, ReturnType<typeof emptyCounts>> = {};
  for (const d of drafts) {
    const row = (byAuthor[d.author] ??= emptyCounts(format));
    row[d.column] = (row[d.column] ?? 0) + 1;
  }
  return { at: now, byAuthor };
}

/** Card writes stay open through clustering (D10). */
export const CARD_WRITE: readonly Phase[] = ['gather', 'cluster'];

export type Who<K extends EventType> = K extends RoomEventType ? 'room' : 'anyone' | 'facilitator';
export type ActorFor<K extends EventType> = K extends RoomEventType ? RoomActor : PlayerActor;

export interface Rule<K extends EventType> {
  readonly who: Who<K>;
  /** Every row names its phases, so what `done` still takes is a property of the table: phase/back, room/close and the room's own events. */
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

/** The first `max` code points, so a cut never splits a character's surrogate pair. */
const clip = (text: string, max: number): string => [...text].slice(0, max).join('');

const newId = {
  draft: (ctx: Ctx) => ctx.ids() as DraftId,
  card: (ctx: Ctx) => ctx.ids() as CardId,
  theme: (ctx: Ctx) => ctx.ids() as ThemeId,
  prev: (ctx: Ctx) => ctx.ids() as PrevId,
  action: (ctx: Ctx) => ctx.ids() as ActionId,
  statement: (ctx: Ctx) => ctx.ids() as StatementId,
};

function isMember(s: RetroState, id: PlayerId): boolean {
  return s.players.some((p) => p.id === id && p.status !== 'removed');
}
function isPresent(s: RetroState, id: PlayerId): boolean {
  return s.players.some((p) => p.id === id && p.status === 'present');
}

/**
 * The owner to store. A player must be in the room only when they are not already the
 * owner, so a flag whose owner left still takes other edits.
 */
function checkOwner(s: RetroState, owner: ActionOwner, current: ActionOwner | null): Result<ActionOwner, Rejection> {
  if (owner.kind === 'outside') {
    const name = clean(owner.name, 1, LIMITS.longText);
    return name === null ? no({ code: 'invalid-text' }) : { ok: true, value: ownerFromText(name) };
  }
  if (owner.kind === 'player' && !(current?.kind === 'player' && current.id === owner.id)) {
    if (!isMember(s, owner.id)) return no({ code: 'no-such-player' });
    if (!isPresent(s, owner.id)) return no({ code: 'owner-not-present' });
  }
  return { ok: true, value: owner };
}
function checkDue(due: ActionDue): Result<ActionDue, Rejection> {
  return due.kind === 'date' && !DATE.test(due.date) ? no({ code: 'invalid-date' }) : { ok: true, value: due };
}

/** What a previous action is when nothing says otherwise: a plain pasted line, an older page or an older saved room. */
export const NEW_ITEM = { kind: 'action', waited: 0 } as const satisfies Pick<PreviousAction, 'kind' | 'waited'>;

export const hasOutcome = (a: Action) => a.outcome.trim() !== '';
/** An action or an experiment: something with an owner, a due and a flag. */
export const isTodo = (a: Action): a is Todo => a.kind !== 'insight';
export const isPlantedTodo = (a: Action): a is PlantedTodo => isTodo(a) && a.stage === 'planted';
const plant = (a: Action, progress: Progress = 'not started'): Action =>
  isTodo(a) ? { ...a, stage: 'planted', progress } : { ...a, stage: 'planted' };

/** The outcome as an insight, without whatever an insight cannot have. */
export const asInsight = ({ id, stage, outcome, link, from }: Pick<Action, 'id' | 'stage' | 'outcome' | 'link' | 'from'>): Insight => ({
  id,
  kind: 'insight',
  stage,
  outcome,
  link,
  from,
  owner: { kind: 'none' },
  due: { kind: 'none' },
  dueHint: '',
});

/** The outcome as something to do. An insight starts again from the defaults. */
function asTodo(a: Action): Todo {
  if (isTodo(a)) return a;
  const { id, stage, outcome, link, from } = a;
  const todo = { id, kind: 'action', outcome, link, from, owner: { kind: 'team' }, due: { kind: 'next-retro' }, dueHint: '' } as const;
  return stage === 'planted' ? { ...todo, stage, progress: 'not started' } : { ...todo, stage };
}

/** Sets something an insight cannot have. Blank values are what an insight already holds, and a page from before T90 sends them. */
const setsTodoField = ({ owner, due, progress }: Pick<ActionPatch, 'owner' | 'due' | 'progress'>): boolean =>
  (owner !== undefined && owner.kind !== 'none') || (due !== undefined && due.kind !== 'none') || progress === 'in progress';

const dropVotes = (s: RetroState, id: ActionId): RetroState['confidence'] => ({ ...s.confidence, votes: without(s.confidence.votes, id) });

/** What Finish does with the drafts still on the board: plants those with text, drops the empty ones. */
export function leftoverDrafts(actions: readonly Action[]): { readonly planted: number; readonly dropped: number } {
  const drafts = actions.filter((a) => a.stage === 'draft');
  const planted = drafts.filter(hasOutcome).length;
  return { planted, dropped: drafts.length - planted };
}

const OPEN: readonly Phase[] = OPEN_PHASES;

/** The next trail phase. Never `done`, which only retro/finish enters. */
export function nextPhase(p: Phase): OpenPhase | null {
  const i = OPEN.indexOf(p);
  return i < 0 ? null : (OPEN_PHASES[i + 1] ?? null);
}
/** The phase before. From `done` that is `actions`: a reopen. */
export function prevPhase(p: Phase): OpenPhase | null {
  return OPEN_PHASES[PHASES.indexOf(p) - 1] ?? null;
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
 * Never the gather: a refusal there would tell the facilitator live that somebody has started
 * writing (D5, as in cards/reveal). Nobody can write before it, so stepping back shows only that a card exists.
 */
const FORMAT_OPEN: readonly Phase[] = ['context', 'review'];

/**
 * What setup shows for format/set. Read from the stepped snapshot, never from `drafts`, so it moves
 * for nobody when a card is written. It can read open while a draft waits for the next refresh; the rule still refuses.
 */
export const formatOpen = (s: RetroState): boolean =>
  FORMAT_OPEN.includes(s.phase) && s.revealed.length === 0 && Object.keys(s.pendingSnapshot.byAuthor).length === 0;

const startTimer = (t: Timer, now: number): Timer =>
  t.kind === 'running' ? t : { kind: 'running', durationMs: t.durationMs, endsAt: now + (t.kind === 'paused' ? t.remainingMs : t.durationMs) };

/**
 * Moves to `phase`, putting this phase's timer by and taking that one's up where it was left: time
 * spent in another phase does not count against it. A topic's clock does run on while the retro is
 * out of the vote; its raised hands go down. `done` has no timer, so it is never put by.
 */
function enter(s: RetroState, phase: Phase, now: number): RetroState {
  const held: Partial<Record<Phase, Parked>> = s.timers;
  const { [phase]: parked, ...others } = held;
  const timers = s.phase === 'done' ? others : { ...others, [s.phase]: { timer: s.timer, leftAt: now } };
  return { ...s, phase, timer: parked ? resumed(parked, now) : idleFor(s, phase), timers, hands: [] };
}

type Parked = NonNullable<RetroState['timers'][OpenPhase]>;
const resumed = ({ timer, leftAt }: Parked, now: number): Timer =>
  timer.kind === 'running' ? { ...timer, endsAt: timer.endsAt + now - leftAt } : timer;

/** The running topic joins the discussed list and its raised hands go down. */
function endTopic(s: RetroState): RetroState {
  return s.topic === null ? s : { ...s, topic: null, hands: [], discussed: [...new Set([...s.discussed, s.topic.theme])] };
}

/** A check that is off has nothing to close, and can still be switched on after a step back. */
const closeHealth = (s: RetroState): RetroState => (s.health.statements.length === 0 ? s : { ...s, health: { ...s.health, closed: true } });

/** Leaving or removal lowers the hand. */
const dropHand = (hands: readonly PlayerId[], player: PlayerId): readonly PlayerId[] =>
  hands.includes(player) ? hands.filter((p) => p !== player) : hands;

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

function without<K extends string, V>(record: Readonly<Record<K, V>>, key: K): Record<K, V> {
  const { [key]: _gone, ...rest } = record;
  return rest as Record<K, V>;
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

/** The notes once `id` is dropped: its note joins `into`'s, cut at the limit, or goes with it. */
function moveNote(notes: RetroState['topicNotes'], id: ThemeId, into: ThemeId | null): RetroState['topicNotes'] {
  const rest = without(notes, id);
  if (into === null || notes[id] === undefined) return rest;
  return { ...rest, [into]: clip([notes[into] ?? '', notes[id]].join('\n').trim(), LIMITS.longText).trim() };
}

/**
 * Removes a theme and moves everything that names it to `into`: its cards,
 * pebbles, discussed entry, note and topic. With `into` null they are dropped (and its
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
    topicNotes: moveNote(s.topicNotes, id, into),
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
      if (!s.format.columns.some((c) => c.id === e.column)) return no({ code: 'no-such-column' });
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
        pendingSnapshot: snapshotPending(s.format, [], ctx.now),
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
  'health/set': {
    who: 'facilitator',
    phases: ['context'],
    run: (s, e, _by, ctx) => {
      // The view's answered count already shows whether anyone has scored, so this refusal says nothing new.
      if (s.health.closed || Object.keys(s.health.scores).length > 0) return no({ code: 'health-locked' });
      const texts = parseStatements(e.statements);
      if (texts === null) return no({ code: 'invalid-statements' });
      return ok({ ...s, health: { ...s.health, statements: texts.map((text) => ({ id: newId.statement(ctx), text })) } });
    },
  },
  'health/score': {
    who: 'anyone',
    phases: ['context'],
    run: (s, e, by) => {
      const { statements, scores, closed } = s.health;
      if (closed) return no({ code: 'answers-closed' });
      if (!statements.some((x) => x.id === e.statement)) return no({ code: 'no-such-statement' });
      return ok({ ...s, health: { ...s.health, scores: { ...scores, [e.statement]: { ...scores[e.statement], [by.id]: e.score } } } });
    },
  },
  'health/close': {
    who: 'facilitator',
    phases: ['context'],
    run: (s) => ok(closeHealth(s)),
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
      // A timer nobody has started follows the plan; a running or paused one is the facilitator's.
      const timers = Object.fromEntries(Object.entries(s.timers).filter(([, t]) => t.timer.kind !== 'idle'));
      const next = { ...s, plan: { minutes }, timers };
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
  'format/set': {
    who: 'facilitator',
    phases: FORMAT_OPEN,
    run: (s, e) => {
      // Counts of drafts deleted since the last refresh lock it too: taking it would show they are gone early (D5).
      if (!formatOpen(s) || s.drafts.length > 0) return no({ code: 'format-locked' });
      return ok({ ...s, format: formatOf(e.format) });
    },
  },

  'phase/advance': {
    who: 'facilitator',
    phases: OPEN,
    run: (s, _e, _by, ctx) => {
      const next = nextPhase(s.phase);
      if (next === null) return no({ code: 'no-next-phase' });
      const leavingContext = s.phase === 'context';
      const entered = enter(s, next, ctx.now);
      return ok({
        ...entered,
        timer: entered.timer.kind === 'idle' ? startTimer(entered.timer, ctx.now) : entered.timer,
        moodsClosed: s.moodsClosed || leavingContext,
        health: leavingContext ? closeHealth(s).health : s.health,
        startedAt: s.startedAt ?? (leavingContext ? ctx.now : null),
      });
    },
  },
  'phase/back': {
    who: 'facilitator',
    phases: PHASES,
    run: (s, _e, _by, ctx) => {
      const prev = prevPhase(s.phase);
      return prev === null ? no({ code: 'no-previous-phase' }) : ok(enter(s, prev, ctx.now));
    },
  },
  'timer/set': {
    who: 'facilitator',
    phases: OPEN,
    run: (s, e, _by, ctx) => {
      if (!Number.isInteger(e.durationMs) || e.durationMs <= 0) return no({ code: 'invalid-duration' });
      const set: Timer = { kind: 'idle', durationMs: e.durationMs };
      return ok({ ...s, timer: s.timer.kind === 'running' ? startTimer(set, ctx.now) : set });
    },
  },
  'timer/pause': {
    who: 'facilitator',
    phases: OPEN,
    run: (s, _e, _by, ctx) => {
      const t = s.timer;
      if (t.kind !== 'running') return no({ code: 'timer-state' });
      const remainingMs = t.endsAt - ctx.now;
      return ok({ ...s, timer: { kind: 'paused', durationMs: t.durationMs, remainingMs } });
    },
  },
  'timer/resume': {
    who: 'facilitator',
    phases: OPEN,
    run: (s, _e, _by, ctx) => {
      if (s.timer.kind === 'running') return no({ code: 'timer-state' });
      return ok({ ...s, timer: startTimer(s.timer, ctx.now) });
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
      const items = [];
      for (const item of e.items) {
        const text = clean(item.text, 1, LIMITS.longText);
        const ownerHint = clean(item.ownerHint, 0, LIMITS.longText);
        const due = clean(item.due, 0, LIMITS.longText);
        if (text === null || ownerHint === null || due === null) {
          return no({ code: 'invalid-text' });
        }
        const { kind, waited } = { ...NEW_ITEM, ...item };
        if (!Number.isSafeInteger(waited) || waited < 0 || waited > LIMITS.waited) return no({ code: 'invalid-text' });
        items.push({ id: newId.prev(ctx), text, ownerHint, due, kind, waited, status: { kind: 'open' as const } });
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
      const players = s.players.filter((p) => p.status !== 'removed');
      // What a carried or rescoped mark hands to its draft action.
      let draft: Pick<Todo, 'outcome' | 'owner' | 'due' | 'dueHint'> | null = null;
      if (e.status.kind === 'rescoped') {
        const outcome = clean(e.status.outcome, 1, LIMITS.longText);
        const ownerHint = clean(e.status.ownerHint, 0, LIMITS.longText);
        if (outcome === null || ownerHint === null) return no({ code: 'invalid-text' });
        const due = e.status.due;
        if (due !== null && !DATE.test(due)) return no({ code: 'invalid-date' });
        status = { kind: 'rescoped', outcome, ownerHint, due };
        draft = { outcome, owner: ownerIn(players, ownerHint), ...dueFromText(due ?? '') };
      } else if (e.status.kind === 'carried') {
        draft = { outcome: prev.text, owner: ownerIn(players, prev.ownerHint), ...dueFromText(prev.due) };
      }
      const previous = s.previous.map((p) => (p.id === e.id ? { ...p, status } : p));
      const i = s.actions.findIndex((a) => a.from === e.id);
      const existing = s.actions[i];
      let actions: readonly Action[] = s.actions;
      if (draft !== null) {
        actions =
          existing === undefined
            ? [...s.actions, { id: newId.action(ctx), kind: prev.kind, stage: 'draft', link: '', from: e.id, ...draft }]
            : existing.stage === 'draft'
              ? replaceAt(s.actions, i, { ...(isTodo(existing) ? existing : { ...asTodo(existing), kind: prev.kind }), ...draft })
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
      // Starting a topic over a running one ends that one first, as topic/end would.
      return ok({
        ...endTopic(s),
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
  'topic/note': {
    who: 'facilitator',
    phases: ['vote'],
    run: (s, e) => {
      if (s.topic?.theme !== e.theme && !s.discussed.includes(e.theme)) return no({ code: 'no-topic' });
      const text = clean(e.text, 0, LIMITS.longText);
      if (text === null) return no({ code: 'invalid-text' });
      return ok({ ...s, topicNotes: text === '' ? without(s.topicNotes, e.theme) : { ...s.topicNotes, [e.theme]: text } });
    },
  },
  'hand/raise': {
    who: 'anyone',
    phases: ['vote'],
    run: (s, _e, by) => {
      if (s.topic === null) return no({ code: 'no-topic' });
      return s.hands.includes(by.id) ? ok(s) : ok({ ...s, hands: [...s.hands, by.id] });
    },
  },
  'hand/lower': {
    who: 'anyone',
    phases: ['vote'],
    run: (s, e, by) => {
      if (e.player !== by.id && s.facilitator !== by.id) return no({ code: 'not-facilitator' });
      const hands = dropHand(s.hands, e.player);
      return hands === s.hands ? ok(s) : ok({ ...s, hands });
    },
  },

  'action/draft': {
    who: 'anyone',
    phases: ['actions'],
    run: (s, e, _by, ctx) => {
      const outcome = clean(e.outcome, e.plant ? 1 : 0, LIMITS.longText);
      if (outcome === null) return no({ code: 'invalid-text' });
      const add = (draft: Action) => ok({ ...s, actions: [...s.actions, e.plant ? plant(draft) : draft] });
      const kind = e.kind ?? 'action';
      if (kind === 'insight') {
        if (setsTodoField(e)) return no({ code: 'no-such-action' });
        return add(asInsight({ id: newId.action(ctx), stage: 'draft', outcome, link: '', from: null }));
      }
      const owner = checkOwner(s, e.owner ?? { kind: 'team' }, null);
      if (!owner.ok) return owner;
      const due = checkDue(e.due ?? { kind: 'next-retro' });
      if (!due.ok) return due;
      return add({
        id: newId.action(ctx),
        kind,
        stage: 'draft',
        outcome,
        owner: owner.value,
        due: due.value,
        link: '',
        from: null,
        dueHint: '',
      });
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
      const kind = p.kind ?? a.kind;
      if (kind === 'insight' && setsTodoField(p)) return no({ code: 'no-such-action' });
      const outcome = p.outcome === undefined ? a.outcome : clean(p.outcome, a.stage === 'planted' ? 1 : 0, LIMITS.longText);
      const link = p.link === undefined ? a.link : clean(p.link, 0, LIMITS.longText);
      if (outcome === null || link === null) return no({ code: 'invalid-text' });
      if (kind === 'insight') {
        return ok({ ...s, actions: replaceAt(s.actions, i, asInsight({ ...a, outcome, link })), confidence: dropVotes(s, a.id) });
      }
      const todo = asTodo(a);
      const owner = checkOwner(s, p.owner ?? todo.owner, todo.owner);
      if (!owner.ok) return owner;
      const due = checkDue(p.due ?? todo.due);
      if (!due.ok) return due;
      const edited: Todo = { ...todo, kind, outcome, link, owner: owner.value, due: due.value };
      return ok({
        ...s,
        actions: replaceAt(s.actions, i, edited.stage === 'planted' ? { ...edited, progress: p.progress ?? edited.progress } : edited),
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
      if (!isTodo(a) && setsTodoField(e)) return no({ code: 'no-such-action' });
      if (a.stage === 'planted') return ok(s);
      if (!hasOutcome(a)) return no({ code: 'invalid-text' });
      return ok({ ...s, actions: replaceAt(s.actions, i, plant(a, e.progress)) });
    },
  },
  'action/remove': {
    who: 'anyone',
    phases: ['actions'],
    run: (s, e) =>
      s.actions.some((a) => a.id === e.id)
        ? ok({
            ...s,
            actions: s.actions.filter((a) => a.id !== e.id),
            confidence: dropVotes(s, e.id),
          })
        : no({ code: 'no-such-action' }),
  },
  'confidence/vote': {
    who: 'anyone',
    phases: ['actions'],
    run: (s, e, by) => {
      const { votes, closed } = s.confidence;
      if (closed) return no({ code: 'answers-closed' });
      if (!s.actions.some((a) => a.id === e.action && isPlantedTodo(a))) return no({ code: 'no-such-action' });
      return ok({ ...s, confidence: { closed, votes: { ...votes, [e.action]: { ...votes[e.action], [by.id]: e.score } } } });
    },
  },
  'confidence/close': {
    who: 'facilitator',
    phases: ['actions'],
    run: (s) => ok({ ...s, confidence: { ...s.confidence, closed: true } }),
  },
  'rating/give': {
    who: 'anyone',
    phases: ['actions'],
    run: (s, e, by) => {
      const { votes, closed } = s.rating;
      return closed ? no({ code: 'answers-closed' }) : ok({ ...s, rating: { closed, votes: { ...votes, [by.id]: e.score } } });
    },
  },
  'rating/close': {
    who: 'facilitator',
    phases: ['actions'],
    run: (s) => ok({ ...s, rating: { ...s.rating, closed: true } }),
  },
  'nudge/dismiss': {
    who: 'facilitator',
    phases: ['actions'],
    run: (s) => ok({ ...s, nudgeDismissed: true }),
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
      const actions = s.actions.flatMap((a) => (a.stage === 'planted' ? [a] : hasOutcome(a) ? [plant(a)] : []));
      return ok({
        ...enter(endTopic(s), 'done', ctx.now),
        actions,
        // The notes carry the totals. A reopen leaves both reads closed: one late or changed answer
        // could be read by subtracting the totals everyone already saw (D5).
        confidence: { ...s.confidence, closed: true },
        rating: { ...s.rating, closed: true },
        finish: { at: ctx.now, header },
      });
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
      // Their cards, moods, votes, health scores and wrap-up answers stay: deleting them would change a public
      // count, histogram or tally and so name the removed player.
      return ok({
        ...s,
        players: s.players.map((p) => (p.id === e.player ? { ...p, status: 'removed' } : p)),
        nextFacilitator: s.nextFacilitator === e.player ? null : s.nextFacilitator,
        hands: dropHand(s.hands, e.player),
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
      return ok({ ...s, pendingSnapshot: snapshotPending(s.format, s.drafts, ctx.now) });
    },
  },
  'hands/clear': {
    who: 'room',
    phases: PHASES,
    run: (s) => (s.hands.length === 0 ? ok(s) : ok({ ...s, hands: [] })),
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
        hands: e.present ? s.hands : dropHand(s.hands, e.player),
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
