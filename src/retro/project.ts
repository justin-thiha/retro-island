// The security boundary (D5). Every client view of retro state is built here.
// Three guards, each catching what the others cannot:
//   1. Compile time: the anonymous surface may not hold a PlayerId, or an untyped
//      string outside a `text` or `name` field, at any depth (HoldsPlayerId).
//   2. Construction: every card-bearing entry is an object literal of named fields,
//      never a spread, since TypeScript lets extra runtime fields through a spread.
//   3. Runtime tests serialise the view and assert absences (project.test.ts).

import { agenda, rank, tallies, type Agenda } from './agenda';
import { emptyCounts, type ColumnCounts, type ColumnId, type Format } from './formats';
import { CARD_WRITE, formatOpen, isPlantedTodo, LIMITS, rulesOpen } from './rules';
import {
  MOODS,
  type Action,
  type ActionId,
  type Author,
  type CardId,
  type CardRef,
  type Finish,
  type Mood,
  type Pebbles,
  type Phase,
  type Plan,
  type PlayerId,
  type PreviousAction,
  type RetroState,
  type Score,
  type Statement,
  type StatementId,
  type ThemeId,
  type Timer,
  type Topic,
  type VoteRules,
} from './types';

export interface PublicCard {
  readonly id: CardId;
  readonly column: ColumnId;
  readonly text: string;
  readonly theme: ThemeId | null;
  /** Present on every revealed card exactly when authors are revealed; no key at all before. */
  readonly author?: Author;
}

/** The viewer's own cards, pending and revealed. Only ever built for their author. */
export interface MyCard {
  readonly ref: CardRef;
  readonly column: ColumnId;
  readonly text: string;
}

export type Histogram = readonly [number, number, number, number, number];

/** A bare count while open. After close, a histogram only when three or more logged. */
export type MoodView =
  | { readonly kind: 'open'; readonly logged: number; readonly mine: Mood | null }
  | { readonly kind: 'closed'; readonly histogram: Histogram | null; readonly mine: Mood | null };

/** Scores added up. The room sends one only for enough answers (T84). */
export interface Total {
  readonly sum: number;
  readonly n: number;
}

/**
 * Own votes, and while open how many people have voted on anything. Never a count per action
 * while open: with who stands at which flag in view, it would say who voted for what.
 */
export type ConfidenceView =
  | { readonly kind: 'open'; readonly answered: number; readonly mine: Readonly<Record<ActionId, Score>> }
  | {
      readonly kind: 'closed';
      /** Every planted action and experiment, null under the minimum of answers. */
      readonly totals: Readonly<Record<ActionId, Total | null>>;
      readonly mine: Readonly<Record<ActionId, Score>>;
    };

export type RatingView =
  | { readonly kind: 'open'; readonly answered: number; readonly mine: Score | null }
  | { readonly kind: 'closed'; readonly total: Total | null; readonly mine: Score | null };

/**
 * The health check. While open, `answered` is how many people have scored at least one statement,
 * never a count per statement: that would say what whoever just tapped had answered.
 */
export type HealthView =
  | { readonly kind: 'off' }
  | {
      readonly kind: 'open';
      readonly statements: readonly Statement[];
      readonly answered: number;
      readonly mine: Readonly<Record<StatementId, Score>>;
    }
  | {
      readonly kind: 'closed';
      readonly statements: readonly Statement[];
      /** Every statement, null under the minimum of answers. */
      readonly totals: Readonly<Record<StatementId, Total | null>>;
      readonly mine: Readonly<Record<StatementId, Score>>;
    };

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
  /** Public: the room's columns, in display order. Everything that shows a column reads it here. */
  readonly format: Format;
  /**
   * Public, and the same for every viewer: the format can still change, as far as the stepped
   * pending counts know. A draft moves it only when they refresh (D5).
   */
  readonly formatOpen: boolean;
  readonly mood: MoodView;
  readonly health: HealthView;
  readonly previous: readonly PreviousAction[];
  /** Other players' unrevealed cards as counts, as of the last refresh (each reveal, then every 30 s). */
  readonly pending: ColumnCounts;
  /**
   * When `pending` was last refreshed, or null outside the phases that take cards and before the first
   * refresh. Public, and the same for every viewer: the refresh's own time, which no draft moves (D5).
   */
  readonly pendingAt: number | null;
  readonly myCards: readonly MyCard[];
  /** Revealed cards batch by batch, shuffled within each batch. */
  readonly cards: readonly PublicCard[];
  /** Reveals so far. Public: every player sees each reveal happen. */
  readonly batches: number;
  /** Public latch: whether the facilitator has revealed authors. */
  readonly authorsRevealed: boolean;
  readonly themes: readonly { readonly id: ThemeId; readonly name: string }[];
  readonly votes: VotesView;
  /** Null outside the vote, though a running one is kept for the return there. */
  readonly topic: Topic | null;
  /** Past the vote, a topic left running counts too. */
  readonly discussed: readonly ThemeId[];
  /** Public: only the facilitator writes them, and they name nobody. */
  readonly topicNotes: Readonly<Record<ThemeId, string>>;
  /** Public: the hands-up queue names its people by design. Empty while no topic runs. */
  readonly hands: readonly PlayerId[];
  /** Actions are public: owners are named on purpose. */
  readonly actions: readonly Action[];
  readonly confidence: ConfidenceView;
  readonly rating: RatingView;
  readonly nudgeDismissed: boolean;
  readonly nextFacilitator: PlayerId | null;
  /** The projected card's id; its content is in `cards`. */
  readonly crystal: CardId | null;
  /** Null until the facilitator first finishes, and kept while the retro is reopened. Holds no player id. */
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
  'pending' | 'myCards' | 'cards' | 'themes' | 'mood' | 'health' | 'votes' | 'confidence' | 'rating'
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
    format: s.format,
    formatOpen: formatOpen(s),
    mood: moodView(s, viewer),
    health: healthView(s, viewer),
    previous: s.previous,
    pending: pendingCounts(s, viewer),
    pendingAt: CARD_WRITE.includes(s.phase) ? s.pendingSnapshot.at : null,
    myCards: myCards(s, viewer),
    cards: publicCards(s),
    batches: s.batches,
    authorsRevealed: s.authorsRevealed,
    themes: s.themes.map((t) => ({ id: t.id, name: t.name })),
    votes: votesView(s, mine),
    topic: s.phase === 'vote' ? s.topic : null,
    discussed: discussed(s),
    topicNotes: s.topicNotes,
    hands: s.hands,
    actions: s.actions,
    confidence: confidenceView(s, viewer),
    rating: ratingView(s, viewer),
    nudgeDismissed: s.nudgeDismissed,
    nextFacilitator: s.nextFacilitator,
    crystal: s.crystal,
    finish: s.finish === null ? null : { at: s.finish.at, header: s.finish.header },
  };
}

function discussed(s: RetroState): readonly ThemeId[] {
  const left = s.phase === 'actions' ? s.topic : null;
  return left === null || s.discussed.includes(left.theme) ? s.discussed : [...s.discussed, left.theme];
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

function pendingCounts({ format, pendingSnapshot }: RetroState, viewer: PlayerId): ColumnCounts {
  const counts = emptyCounts(format);
  for (const [author, row] of Object.entries(pendingSnapshot.byAuthor)) {
    if (author === viewer) continue;
    for (const { id } of format.columns) counts[id] = (counts[id] ?? 0) + (row[id] ?? 0);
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

function total(votes: Readonly<Record<PlayerId, Score>>): Total | null {
  const scores = Object.values(votes);
  return scores.length < LIMITS.moodHistogramMin ? null : { sum: scores.reduce<number>((a, b) => a + b, 0), n: scores.length };
}

type Votes<Id extends string> = Readonly<Record<Id, Readonly<Record<PlayerId, Score>>>>;

/** The viewer's own scores, in the order of `ids`: the votes' own order would show which one someone else answered first. */
function ownScores<Id extends string>(ids: readonly Id[], votes: Votes<Id>, viewer: PlayerId): Record<Id, Score> {
  return Object.fromEntries(ids.flatMap((id) => (votes[id]?.[viewer] === undefined ? [] : [[id, votes[id][viewer]]]))) as Record<Id, Score>;
}

/** How many people answered anything at all. */
const answeredBy = (votes: Votes<string>): number => new Set(Object.values(votes).flatMap((by) => Object.keys(by))).size;

const totals = <Id extends string>(ids: readonly Id[], votes: Votes<Id>): Record<Id, Total | null> =>
  Object.fromEntries(ids.map((id) => [id, total(votes[id] ?? {})])) as Record<Id, Total | null>;

function confidenceView(s: RetroState, viewer: PlayerId): ConfidenceView {
  const { votes, closed } = s.confidence;
  const mine = ownScores(s.actions.map((a) => a.id), votes, viewer);
  if (!closed) return { kind: 'open', answered: answeredBy(votes), mine };
  return { kind: 'closed', totals: totals(s.actions.filter(isPlantedTodo).map((a) => a.id), votes), mine };
}

function healthView(s: RetroState, viewer: PlayerId): HealthView {
  const { scores, closed } = s.health;
  if (s.health.statements.length === 0) return { kind: 'off' };
  const statements = s.health.statements.map(({ id, text }) => ({ id, text }));
  const ids = statements.map((x) => x.id);
  const mine = ownScores(ids, scores, viewer);
  return closed ? { kind: 'closed', statements, totals: totals(ids, scores), mine } : { kind: 'open', statements, answered: answeredBy(scores), mine };
}

function ratingView(s: RetroState, viewer: PlayerId): RatingView {
  const { votes, closed } = s.rating;
  const mine = votes[viewer] ?? null;
  return closed ? { kind: 'closed', total: total(votes), mine } : { kind: 'open', answered: Object.keys(votes).length, mine };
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
