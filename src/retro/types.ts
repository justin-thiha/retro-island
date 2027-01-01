// Retro domain types: state, events, rejections. Plain data only, so the room
// server and the client share this module. PlayerView lives in project.ts.

import type { ColumnCounts, ColumnId, Format, FormatId } from './formats';

declare const brand: unique symbol;
type Brand<T, B extends string> = T & { readonly [brand]: B };

/**
 * The one player id. Server-minted and random by protocol.newPlayerId, never the
 * partyserver connection id (the client chooses that through partysocket's `_pk`,
 * and T08 maps a reconnect token onto a PlayerId). protocol.isPlayerId is its wire guard.
 */
export type PlayerId = Brand<string, 'PlayerId'>;
/** Id of an unrevealed card. Only its author ever sees one. Never reused after reveal. */
export type DraftId = Brand<string, 'DraftId'>;
/** Minted at reveal, after the batch is shuffled. Shares nothing with the DraftId it replaces. */
export type CardId = Brand<string, 'CardId'>;
export type ThemeId = Brand<string, 'ThemeId'>;
export type PrevId = Brand<string, 'PrevId'>;
export type ActionId = Brand<string, 'ActionId'>;
export type StatementId = Brand<string, 'StatementId'>;
/** 2 or 3 Unicode letters or digits, NFC, uppercased. Minted only by rules.parseInitials. */
export type Initials = Brand<string, 'Initials'>;
/** '#RRGGBB', uppercase. Minted only by rules.parseHexColour. */
export type HexColour = Brand<string, 'HexColour'>;

export const PHASES = ['context', 'review', 'gather', 'cluster', 'vote', 'actions', 'done'] as const;
export type Phase = (typeof PHASES)[number];
/** The trail the facilitator walks with advance and back. `done` is entered only by retro/finish, and phase/back reopens it. */
export const OPEN_PHASES = ['context', 'review', 'gather', 'cluster', 'vote', 'actions'] as const satisfies readonly Phase[];
export type OpenPhase = (typeof OPEN_PHASES)[number];
export const MOODS = [0, 1, 2, 3, 4] as const;
export type Mood = (typeof MOODS)[number];
/** A 1 to 5 answer, from least to most. */
export const SCORES = [1, 2, 3, 4, 5] as const;
export type Score = (typeof SCORES)[number];

/**
 * One player's pebbles, duplicates allowed. The count and the most on one theme are
 * the room's VoteRules; rules.ts enforces both on every cast.
 */
export type Pebbles = readonly ThemeId[];

/** One line of the health check, scored 1 to 5. */
export interface Statement {
  readonly id: StatementId;
  readonly text: string;
}

/** The team health check (T83). */
export interface Health {
  /** Empty while the check is off, otherwise a set parseStatements passed. */
  readonly statements: readonly Statement[];
  /** Never projected. */
  readonly scores: Readonly<Record<StatementId, Readonly<Record<PlayerId, Score>>>>;
  /** One-way latch, as for the moods. Never set while the check is off. */
  readonly closed: boolean;
}

/** Minutes per trail phase: each phase's timer starts from its entry. */
export type PhaseMinutes = Readonly<Record<OpenPhase, number>>;

/** The retro's time plan, set at setup by agenda/set. Not the vote's topic agenda (agenda.ts). */
export interface Plan {
  readonly minutes: PhaseMinutes;
}

/** The vote rules a team may change at setup, fixed once anyone has voted. */
export interface VoteRules {
  /** Pebbles each player gets. */
  readonly pebbles: number;
  /** The most one player may put on one theme; equal to pebbles means no cap. */
  readonly maxOnOneTheme: number;
  /** Topics on the agenda; ties for the last place may add up to two more. */
  readonly topics: number;
  /** A topic's timebox when it starts. */
  readonly topicMinutes: number;
}

export type Result<T, E> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

/** What is left (`endsAt` less now, or `remainingMs`) goes negative once the time is up. */
export type Timer =
  | { readonly kind: 'idle'; readonly durationMs: number }
  | { readonly kind: 'running'; readonly durationMs: number; readonly endsAt: number }
  | { readonly kind: 'paused'; readonly durationMs: number; readonly remainingMs: number };

export type PlayerStatus = 'present' | 'away' | 'removed';
export interface Player {
  readonly id: PlayerId;
  readonly name: string;
  /** Duplicates allowed: colour is what tells two players with the same initials apart. */
  readonly initials: Initials;
  /** Unique across every row, removed players included. */
  readonly colour: HexColour;
  readonly status: PlayerStatus;
}

/** What a revealed card says about its writer once authors are revealed. Never an id. */
export interface Author {
  readonly initials: Initials;
  readonly colour: HexColour;
}

/**
 * Drafts per author per column, as they stood at `at`. Written only by room/tick
 * (when due) and cards/reveal. Never projected as is: project sums every row but
 * the viewer's.
 */
export interface PendingSnapshot {
  /** ctx.now of the last refresh; null before the first. */
  readonly at: number | null;
  /** Authors with no drafts are absent. */
  readonly byAuthor: Readonly<Record<PlayerId, ColumnCounts>>;
}

export interface DraftCard {
  readonly id: DraftId;
  readonly author: PlayerId;
  readonly column: ColumnId;
  readonly text: string;
}

/** No author field: authorship of revealed cards lives only in RetroState.authorship. */
export interface RevealedCard {
  readonly id: CardId;
  readonly batch: number;
  readonly column: ColumnId;
  readonly text: string;
  readonly theme: ThemeId | null;
}

export interface Theme {
  readonly id: ThemeId;
  readonly name: string;
}

export type PrevStatus =
  | { readonly kind: 'open' }
  /** `dropped` marks an experiment the team stopped rather than kept as a habit. Not a kind of its own: a page from before T91 crashes on a kind it does not know. */
  | { readonly kind: 'done'; readonly dropped?: boolean }
  | { readonly kind: 'carried' }
  | {
      readonly kind: 'rescoped';
      readonly outcome: string;
      readonly ownerHint: string;
      /** A calendar date (YYYY-MM-DD) or null. */
      readonly due: string | null;
    };

/** Owner and due are last retro's own words, because its players are not this room's. ownerDue.ts reads them. */
export interface PreviousInput {
  readonly text: string;
  readonly ownerHint: string;
  readonly due: string;
  /** Left out by a plain pasted line and by a page from before T91: an action. */
  readonly kind?: TodoKind;
  /** Retros it has been carried through already. Left out: 0. */
  readonly waited?: number;
}

export interface PreviousAction extends Required<PreviousInput> {
  readonly id: PrevId;
  readonly status: PrevStatus;
}

/** Who owns an action (D21). An outside name is never empty. */
export type ActionOwner =
  | { readonly kind: 'team' }
  | { readonly kind: 'player'; readonly id: PlayerId }
  | { readonly kind: 'outside'; readonly name: string }
  | { readonly kind: 'none' };
/** When an action is due (D21). `date` is a calendar date (YYYY-MM-DD). */
export type ActionDue =
  | { readonly kind: 'next-retro' }
  | { readonly kind: 'date'; readonly date: string }
  | { readonly kind: 'none' };

/** What the room agreed (D21): something to do, something to try, or something learned that needs no action. */
export const OUTCOME_KINDS = ['action', 'experiment', 'insight'] as const;
export type OutcomeKind = (typeof OUTCOME_KINDS)[number];
/** The kinds with an owner and a due, which the next retro checks. */
export const TODO_KINDS = ['action', 'experiment'] as const satisfies readonly OutcomeKind[];
export type TodoKind = (typeof TODO_KINDS)[number];

interface ActionCommon {
  readonly id: ActionId;
  readonly outcome: string;
  readonly link: string;
  /** Set when carried or rescoped from a previous action. At most one action per PrevId. */
  readonly from: PrevId | null;
}
interface TodoCommon extends ActionCommon {
  readonly kind: TodoKind;
  readonly owner: ActionOwner;
  readonly due: ActionDue;
  /** Last retro's due when it was not a date ("next sprint"), kept as text beside `due`. Empty otherwise. */
  readonly dueHint: string;
}
export type PlantedTodo = TodoCommon & { readonly stage: 'planted'; readonly progress: Progress };
export type Todo = (TodoCommon & { readonly stage: 'draft' }) | PlantedTodo;
/** Nobody owns it and it is never due. Planted means the room agreed it: it plants no flag. */
export interface Insight extends ActionCommon {
  readonly kind: 'insight';
  readonly stage: 'draft' | 'planted';
  readonly owner: { readonly kind: 'none' };
  readonly due: { readonly kind: 'none' };
  readonly dueHint: '';
  readonly progress?: never;
}
export type Action = Todo | Insight;
export type Progress = 'not started' | 'in progress';

export interface Topic {
  readonly theme: ThemeId;
  readonly endsAt: number;
  readonly durationMs: number;
}

/**
 * The whole retro, plain JSON. Arrays where order matters (revealed is batch-major
 * and shuffled within a batch; themes in creation order, the tie-break). Records
 * where the key owns the slot.
 */
export interface RetroState {
  readonly closed: boolean;
  readonly phase: Phase;
  /** Set once, when the facilitator first leaves `context`. */
  readonly startedAt: number | null;
  /** The current phase's timer. */
  readonly timer: Timer;
  /** The timers of the other phases visited so far, each as its phase left it and when. Never projected. */
  readonly timers: Partial<Readonly<Record<OpenPhase, { readonly timer: Timer; readonly leftAt: number }>>>;
  readonly facilitator: PlayerId | null;
  readonly players: readonly Player[];
  readonly purpose: string;
  readonly icebreaker: string;
  readonly plan: Plan;
  readonly rules: VoteRules;
  /** The room's columns, whole, so a saved room reads the same whatever this build's table says. */
  readonly format: Format;

  readonly moods: Readonly<Record<PlayerId, Mood>>;
  /** One-way latch: a histogram shown twice leaks by subtraction. */
  readonly moodsClosed: boolean;
  readonly health: Health;

  readonly previous: readonly PreviousAction[];

  readonly drafts: readonly DraftCard[];
  readonly revealed: readonly RevealedCard[];
  /** Written only by reveal. Never projected. */
  readonly authorship: Readonly<Record<CardId, PlayerId>>;
  readonly batches: number;
  /** Stepped pending counts (D5 amendment): live drafts never reach another viewer's count. */
  readonly pendingSnapshot: PendingSnapshot;
  /** One-way latch. Set by authors/reveal; nothing clears it. */
  readonly authorsRevealed: boolean;
  readonly themes: readonly Theme[];

  readonly votes: Readonly<Record<PlayerId, Pebbles>>;
  /** One-way latch. */
  readonly votingClosed: boolean;
  /** Kept while the retro is in another phase, so it still runs on return to the vote. The projection shows it in the vote only. */
  readonly topic: Topic | null;
  readonly discussed: readonly ThemeId[];
  /** What was said and decided on each topic, by theme rather than on `topic` so it outlives the topic. Never holds an empty note. */
  readonly topicNotes: Readonly<Record<ThemeId, string>>;
  /**
   * Raised hands, oldest first, no duplicates. Belongs to the running topic: whatever
   * ends the topic or leaves the vote empties it, so it is empty whenever `topic` is null.
   */
  readonly hands: readonly PlayerId[];

  readonly actions: readonly Action[];
  /** How sure each player is that a planted action happens (T84). `closed` is a one-way latch, as for the moods. */
  readonly confidence: { readonly votes: Readonly<Record<ActionId, Readonly<Record<PlayerId, Score>>>>; readonly closed: boolean };
  /** How worthwhile the retro was to each player (T84). `closed` is a one-way latch. */
  readonly rating: { readonly votes: Readonly<Record<PlayerId, Score>>; readonly closed: boolean };
  /** The facilitator put away the note at the fourth action (T93). Kept through a reopen. */
  readonly nudgeDismissed: boolean;
  readonly nextFacilitator: PlayerId | null;
  /** The card projected above the crystal: null or a card in `revealed`. */
  readonly crystal: CardId | null;
  /** Set by retro/finish and kept through a reopen, until the next finish replaces it. The header is shared so the printout and the facilitator's file match. */
  readonly finish: Finish | null;
}

export interface Finish {
  readonly at: number;
  readonly header: string;
}

export type CardRef =
  | { readonly kind: 'draft'; readonly id: DraftId }
  | { readonly kind: 'revealed'; readonly id: CardId };

export interface ActionPatch {
  /** To an insight clears owner, due and progress, and drops its votes. From one starts at the defaults. */
  readonly kind?: OutcomeKind;
  readonly outcome?: string;
  readonly owner?: ActionOwner;
  readonly due?: ActionDue;
  readonly link?: string;
  readonly progress?: Progress;
}

export interface PlayerEventMap {
  'card/add': { readonly column: ColumnId; readonly text: string };
  'card/edit': { readonly card: CardRef; readonly text: string };
  'card/delete': { readonly card: CardRef };
  'cards/reveal': { readonly force: boolean };
  'card/assign': { readonly card: CardId; readonly theme: ThemeId | null };
  /** One card starts a theme of its own; two start one together. */
  'theme/create': { readonly name: string; readonly cards: readonly [CardId] | readonly [CardId, CardId] };
  'theme/rename': { readonly theme: ThemeId; readonly name: string };
  'theme/merge': { readonly from: ThemeId; readonly into: ThemeId };
  /** Changes no state: the room server nudges the author directly (D5). */
  'clarify/ping': { readonly card: CardId };
  'mood/log': { readonly mood: Mood };
  'moods/close': {};
  /** Replaces the statements; an empty list switches the check off. Refused once anyone has answered. */
  'health/set': { readonly statements: readonly string[] };
  /** A repeat replaces the sender's earlier score for that statement. */
  'health/score': { readonly statement: StatementId; readonly score: Score };
  'health/close': {};
  'phase/advance': {};
  'phase/back': {};
  'timer/set': { readonly durationMs: number };
  'timer/pause': {};
  'timer/resume': {};
  'timer/extend': { readonly ms: number };
  'room/purpose': { readonly text: string };
  'room/icebreaker': { readonly text: string };
  'room/close': {};
  /** The time plan: minutes per phase. A preset is one of PLAN_PRESETS. */
  'agenda/set': { readonly minutes: PhaseMinutes };
  /** Accepted only before the vote, and only while nobody has a pebble down. */
  'rules/set': { readonly rules: VoteRules };
  /** Accepted only before the gather, and only while no card exists. */
  'format/set': { readonly format: FormatId };
  'previous/set': { readonly items: readonly PreviousInput[] };
  'previous/mark': { readonly id: PrevId; readonly status: PrevStatus };
  'vote/cast': { readonly theme: ThemeId };
  'vote/take': { readonly theme: ThemeId };
  'voting/close': {};
  'topic/start': { readonly theme: ThemeId };
  'topic/extend': { readonly ms: number };
  'topic/end': {};
  /** Replaces the note on the running topic or a discussed one. Empty text removes it. */
  'topic/note': { readonly theme: ThemeId; readonly text: string };
  /** For the sender only: the payload names nobody. */
  'hand/raise': {};
  /** Your own hand, or anyone's when you are the facilitator. */
  'hand/lower': { readonly player: PlayerId };
  /** Kind defaults to action, owner and due to the team and next retro. An insight takes neither. `plant` plants it at once: the sender cannot know the new id. */
  'action/draft': {
    readonly outcome: string;
    readonly kind?: OutcomeKind;
    readonly owner?: ActionOwner;
    readonly due?: ActionDue;
    readonly plant?: boolean;
  };
  'action/edit': { readonly id: ActionId; readonly patch: ActionPatch };
  'action/plant': { readonly id: ActionId; readonly progress?: Progress };
  'action/remove': { readonly id: ActionId };
  /** Planted actions and experiments only. A repeat replaces the sender's earlier vote on that action. */
  'confidence/vote': { readonly action: ActionId; readonly score: Score };
  'confidence/close': {};
  /** A repeat replaces the sender's earlier rating. */
  'rating/give': { readonly score: Score };
  'rating/close': {};
  /** For the whole room, and for good. */
  'nudge/dismiss': {};
  'next/set': { readonly player: PlayerId | null };
  'next/spin': {};
  'crystal/place': { readonly card: CardId };
  'crystal/clear': {};
  'retro/finish': { readonly header: string };
  'facilitator/handover': { readonly to: PlayerId };
  'player/remove': { readonly player: PlayerId };
  'authors/reveal': {};
}

/** Events only the room server originates, after authenticating a connection or the facilitator link. */
export interface RoomEventMap {
  'player/join': {
    readonly player: PlayerId;
    readonly name: string;
    /** Raw; the rule parses it. */
    readonly initials: string;
    /** Raw; the rule parses it. */
    readonly colour: string;
  };
  'player/presence': { readonly player: PlayerId; readonly present: boolean };
  'facilitator/claim': { readonly player: PlayerId };
  /** Sent by the room on every server tick. The rule decides whether a refresh is due. */
  'room/tick': {};
  /** Sent by the room when the facilitator switches the raiseHand extra off (T69): every hand comes down. */
  'hands/clear': {};
}

export type EventMap = PlayerEventMap & RoomEventMap;
export type EventType = keyof EventMap;
export type PlayerEventType = keyof PlayerEventMap;
export type RoomEventType = keyof RoomEventMap;

export type EventOf<K extends EventType> = { readonly type: K } & EventMap[K];
export type RetroEvent = { [K in EventType]: EventOf<K> }[EventType];
/** What a client may originate. Room events are unrepresentable here and have no decoder on the server. */
export type PlayerEvent = { [K in PlayerEventType]: EventOf<K> }[PlayerEventType];

export type PlayerActor = { readonly kind: 'player'; readonly id: PlayerId };
export type RoomActor = { readonly kind: 'room' };
export type Actor = PlayerActor | RoomActor;

/** Everything impure arrives here. reduce never reads a clock, a global RNG or a counter. */
export interface Ctx {
  readonly now: number;
  /** Opaque unique string per call. */
  readonly ids: () => string;
  /** Uniform in [0, 1). */
  readonly random: () => number;
}

export interface RejectionMap {
  'room-closed': {};
  'not-a-player': {};
  'wrong-actor': {};
  'not-facilitator': {};
  'wrong-phase': { readonly opensIn: readonly Phase[] };
  'no-next-phase': {};
  'no-previous-phase': {};
  'invalid-text': {};
  'invalid-date': {};
  'invalid-duration': {};
  /** Covers both "unknown" and "not yours", so probing an id learns nothing. */
  'no-such-card': {};
  /** Edit or delete of a revealed card before authors/reveal, whoever asks (D5). */
  'card-locked': {};
  'no-such-theme': {};
  'no-such-action': {};
  'no-such-previous': {};
  'no-such-player': {};
  'nothing-to-reveal': {};
  /** authors/reveal before any batch exists. */
  'no-batch-yet': {};
  /** Deliberately says neither the card count nor the author count. */
  'batch-too-small': {};
  'pebbles-spent': {};
  /** The player already has the most pebbles the rules allow on this theme. */
  'theme-capped': {};
  /** rules/set once voting has started: someone's pebbles would change under them. */
  'rules-locked': {};
  'invalid-rules': {};
  /** format/set once a card exists: its column would vanish. */
  'format-locked': {};
  'no-such-column': {};
  'no-pebble-there': {};
  'moods-closed': {};
  /** A confidence vote or a rating (T84), or a health score (T83), after its close. */
  'answers-closed': {};
  /** health/set once someone has answered or the check has closed: their scores would lose their statement. */
  'health-locked': {};
  'invalid-statements': {};
  'no-such-statement': {};
  'voting-closed': {};
  'voting-open': {};
  'owner-not-present': {};
  'nobody-to-pick': {};
  'timer-state': {};
  'no-topic': {};
  'room-full': {};
  'colour-taken': {};
  removed: {};
  'self-target': {};
  'too-many-previous': {};
  /** The sender's own cards, face down and revealed. Never says anything about anyone else's (D5). */
  'too-many-cards': {};
  'too-many-themes': {};
  'too-many-actions': {};
}
export type RejectionCode = keyof RejectionMap;
export type Rejection = {
  [K in RejectionCode]: { readonly code: K } & RejectionMap[K];
}[RejectionCode];
