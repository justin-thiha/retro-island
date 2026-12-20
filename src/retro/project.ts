// The security boundary (D5). Every client view of retro state is built here.
// Three guards, each catching what the others cannot:
//   1. Compile time: the anonymous surface may not hold a PlayerId, or an untyped
//      string outside a `text` or `name` field, at any depth (HoldsPlayerId).
//   2. Construction: every card-bearing entry is an object literal of named fields,
//      never a spread, since TypeScript lets extra runtime fields through a spread.
//   3. Runtime tests serialise the view and assert absences (project.test.ts).

import { agenda, rank, tallies, type Agenda } from './agenda';
import { LIMITS, rulesOpen } from './rules';
import {
  COLUMNS,
  MOODS,
  type Action,
  type Author,
  type CardId,
  type CardRef,
  type Column,
  type ColumnCounts,
  type Finish,
  type Mood,
  type Pebbles,
  type PendingSnapshot,
  type Phase,
  type Plan,
  type PlayerId,
  type PreviousAction,
  type RetroState,
  type ThemeId,
  type Timer,
  type Topic,
  type VoteRules,
} from './types';

export interface PublicCard {
  readonly id: CardId;
  readonly column: Column;
  readonly text: string;
  readonly theme: ThemeId | null;
  /** Present on every revealed card exactly when authors are revealed; no key at all before. */
  readonly author?: Author;
}

/** The viewer's own cards, pending and revealed. Only ever built for their author. */
export interface MyCard {
  readonly ref: CardRef;
  readonly column: Column;
  readonly text: string;
}

export type Histogram = readonly [number, number, number, number, number];

/** A bare count while open. After close, a histogram only when three or more logged. */
export type MoodView =
  | { readonly kind: 'open'; readonly logged: number; readonly mine: Mood | null }
  | { readonly kind: 'closed'; readonly histogram: Histogram | null; readonly mine: Mood | null };

/** Own pebbles while open. Tallies and the ranked order only after close. */
export type VotesView =
  | { readonly kind: 'open'; readonly mine: Pebbles; readonly spent: number }
  | {
      readonly kind: 'closed';
      readonly mine: Pebbles;
      readonly spent: number;
      readonly tallies: Readonly<Record<ThemeId, number>>;
      /** Tally descending, ties by theme creation order. */
      readonly order: readonly ThemeId[];
      readonly agenda: Agenda;
    };

export interface PlayerView {
  readonly you: {
    readonly id: PlayerId;
    readonly isFacilitator: boolean;
    readonly pebblesLeft: number;
  };
  readonly closed: boolean;
  readonly phase: Phase;
  readonly startedAt: number | null;
  readonly timer: Timer;
  readonly facilitator: PlayerId | null;
  /** Removed players are omitted. */
  readonly players: readonly {
    readonly id: PlayerId;
    readonly name: string;
    readonly colour: string;
    readonly present: boolean;
  }[];
  readonly purpose: string;
  readonly icebreaker: string;
  /** Public: the time plan every phase's timer starts from. */
  readonly plan: Plan;
  /** Public: the vote rules everyone votes under. */
  readonly rules: VoteRules;
  /**
   * Public: the room would take rules/set now (its phase, and no pebble down or voting
   * closed). It never flips on a cast pebble (D5). It can flip in cluster after a step back
   * from an open vote, when pruning a theme drops every pebble down; votes.spent already
   * shows that room total.
   */
  readonly rulesOpen: boolean;
  readonly mood: MoodView;
  readonly previous: readonly PreviousAction[];
  /** Other players' unrevealed cards as counts, as of the last refresh (each reveal, then every 30 s). */
  readonly pending: ColumnCounts;
  readonly myCards: readonly MyCard[];
  /** Revealed cards batch by batch, shuffled within each batch. */
  readonly cards: readonly PublicCard[];
  /** Reveals so far. Public: every player sees each reveal happen. */
  readonly batches: number;
  /** Public latch: whether the facilitator has revealed authors. */
  readonly authorsRevealed: boolean;
  readonly themes: readonly { readonly id: ThemeId; readonly name: string }[];
  readonly votes: VotesView;
  readonly topic: Topic | null;
  readonly discussed: readonly ThemeId[];
  /** Actions are public: owners are named on purpose. */
  readonly actions: readonly Action[];
  readonly nextFacilitator: PlayerId | null;
  /** The projected card's id; its content is in `cards`. */
  readonly crystal: CardId | null;
  /** Null until the facilitator finishes. Holds no player id. */
  readonly finish: Finish | null;
}

/** Fields that hold user-written text and may be plain strings. */
type TextKey = 'text' | 'name';

/**
 * True if T can carry a player id at any depth: a PlayerId anywhere, or a plain
 * string anywhere but a TextKey field. Branded ids and string literals pass.
 */
export type HoldsPlayerId<T> = [T] extends [never]
  ? false
  : T extends string
    ? T extends PlayerId
      ? true
      : string extends T
        ? true
        : false
    : T extends readonly (infer U)[]
      ? HoldsPlayerId<U>
      : T extends object
        ? true extends {
            [K in keyof T]-?: K extends TextKey
              ? T[K] extends PlayerId
                ? true
                : false
              : HoldsPlayerId<T[K]>;
          }[keyof T]
          ? true
          : false
        : false;

/** The parts of the view that must stay unlinkable to any player. */
type AnonymousSurface = Pick<
  PlayerView,
  'pending' | 'myCards' | 'cards' | 'themes' | 'mood' | 'votes'
>;
type MustBeFalse<T extends false> = T;
export type AnonymousSurfaceIsClean = MustBeFalse<HoldsPlayerId<AnonymousSurface>>;

/** One player's view. Pure and total. */
export function project(s: RetroState, viewer: PlayerId): PlayerView {
  const mine: Pebbles = s.votes[viewer] ?? [];
  return {
    you: {
      id: viewer,
      isFacilitator: s.facilitator === viewer,
      pebblesLeft: s.rules.pebbles - mine.length,
    },
    closed: s.closed,
    phase: s.phase,
    startedAt: s.startedAt,
    timer: s.timer,
    facilitator: s.facilitator,
    players: s.players
      .filter((p) => p.status !== 'removed')
      .map((p) => ({ id: p.id, name: p.name, colour: p.colour, present: p.status === 'present' })),
    purpose: s.purpose,
    icebreaker: s.icebreaker,
    plan: { minutes: { ...s.plan.minutes } },
    rules: { ...s.rules },
    rulesOpen: rulesOpen(s),
    mood: moodView(s, viewer),
    previous: s.previous,
    pending: pendingCounts(s.pendingSnapshot, viewer),
    myCards: myCards(s, viewer),
    cards: publicCards(s),
    batches: s.batches,
    authorsRevealed: s.authorsRevealed,
    themes: s.themes.map((t) => ({ id: t.id, name: t.name })),
    votes: votesView(s, mine),
    topic: s.topic,
    discussed: s.discussed,
    actions: s.actions,
    nextFacilitator: s.nextFacilitator,
    crystal: s.crystal,
    finish: s.finish === null ? null : { at: s.finish.at, header: s.finish.header },
  };
}

/** Two literal shapes, never a spread and never the Player itself as the author. */
function publicCards(s: RetroState): PublicCard[] {
  if (!s.authorsRevealed) {
    return s.revealed.map((c) => ({ id: c.id, column: c.column, text: c.text, theme: c.theme }));
  }
  // Removed players stay in s.players, so their cards keep their plates.
  const players = new Map(s.players.map((p) => [p.id, p]));
  return s.revealed.map((c) => {
    const by = s.authorship[c.id];
    const p = by === undefined ? undefined : players.get(by);
    // Unreachable while authorship is complete; fails closed to no plate.
    if (p === undefined) return { id: c.id, column: c.column, text: c.text, theme: c.theme };
    return {
      id: c.id,
      column: c.column,
      text: c.text,
      theme: c.theme,
      author: { initials: p.initials, colour: p.colour },
    };
  });
}

function pendingCounts(snap: PendingSnapshot, viewer: PlayerId): ColumnCounts {
  const counts: Record<Column, number> = { well: 0, improve: 0, ask: 0 };
  for (const [author, row] of Object.entries(snap.byAuthor)) {
    if (author === viewer) continue;
    for (const column of COLUMNS) counts[column] += row[column];
  }
  return counts;
}

/** Drafts only until authors are revealed: a client that knew its own revealed cards could show them on a shared screen (D5). */
function myCards(s: RetroState, viewer: PlayerId): MyCard[] {
  const drafts = s.drafts
    .filter((d) => d.author === viewer)
    .map((d): MyCard => ({ ref: { kind: 'draft', id: d.id }, column: d.column, text: d.text }));
  if (!s.authorsRevealed) return drafts;
  const revealed = s.revealed
    .filter((c) => s.authorship[c.id] === viewer)
    .map((c): MyCard => ({ ref: { kind: 'revealed', id: c.id }, column: c.column, text: c.text }));
  return [...drafts, ...revealed];
}

function moodView(s: RetroState, viewer: PlayerId): MoodView {
  const logged = Object.values(s.moods);
  const mine = s.moods[viewer] ?? null;
  if (!s.moodsClosed) return { kind: 'open', logged: logged.length, mine };
  if (logged.length < LIMITS.moodHistogramMin) return { kind: 'closed', histogram: null, mine };
  const [h0, h1, h2, h3, h4] = MOODS.map((m) => logged.filter((x) => x === m).length);
  return { kind: 'closed', histogram: [h0 ?? 0, h1 ?? 0, h2 ?? 0, h3 ?? 0, h4 ?? 0], mine };
}

function votesView(s: RetroState, mine: Pebbles): VotesView {
  const spent = s.players.filter(
    (p) => p.status !== 'removed' && (s.votes[p.id]?.length ?? 0) === s.rules.pebbles,
  ).length;
  if (!s.votingClosed) return { kind: 'open', mine, spent };
  const count = tallies(s.themes, s.votes);
  return {
    kind: 'closed',
    mine,
    spent,
    tallies: count,
    order: rank(s.themes, count),
    agenda: agenda(s.themes, count, s.rules.topics),
  };
}
