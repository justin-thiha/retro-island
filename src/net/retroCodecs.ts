// The server's parser for every retro event a client may send: one row per
// player event type. The checks at the bottom pin the table to types.ts, so a
// field added, removed, made optional or re-typed there fails `npm run typecheck`
// until its row here agrees. Room events have no row, so a client can never
// send player/join, player/presence or facilitator/claim.

import { COLUMN_IDS, FORMAT_IDS } from '../retro/formats';
import {
  MOODS,
  OUTCOME_KINDS,
  SCORES,
  TODO_KINDS,
  type ActionId,
  type CardId,
  type DraftId,
  type PlayerEvent,
  type PlayerEventMap,
  type PlayerEventType,
  type PlayerId,
  type PrevId,
  type StatementId,
  type ThemeId,
} from '../retro/types';
import {
  array,
  boolean,
  either,
  FAIL,
  id,
  nullable,
  number,
  oneOf,
  optional,
  string,
  struct,
  tuple,
  union,
  type Codec,
  type Equal,
  type Out,
} from './codec';

const cardId = id<CardId>();
const themeId = id<ThemeId>();
const actionId = id<ActionId>();
const playerId = id<PlayerId>();
const none = struct({});
const progress = oneOf(['not started', 'in progress'] as const);
const outcomeKind = oneOf(OUTCOME_KINDS);
const phaseMinutes = struct({ context: number, review: number, gather: number, cluster: number, vote: number, actions: number });
const voteRules = struct({ pebbles: number, maxOnOneTheme: number, topics: number, topicMinutes: number });

const cardRef = union('kind', {
  draft: struct({ id: id<DraftId>() }),
  revealed: struct({ id: cardId }),
});

const prevStatus = union('kind', {
  open: none,
  done: struct({ dropped: optional(boolean) }),
  carried: none,
  rescoped: struct({ outcome: string, ownerHint: string, due: nullable(string) }),
});

const actionOwner = union('kind', {
  team: none,
  player: struct({ id: playerId }),
  outside: struct({ name: string }),
  none,
});

const actionDue = union('kind', {
  'next-retro': none,
  date: struct({ date: string }),
  none,
});

const PLAYER_EVENT_ROWS = {
  'card/add': struct({ column: oneOf(COLUMN_IDS), text: string }),
  'card/edit': struct({ card: cardRef, text: string }),
  'card/delete': struct({ card: cardRef }),
  'cards/reveal': struct({ force: boolean }),
  'card/assign': struct({ card: cardId, theme: nullable(themeId) }),
  'theme/create': struct({ name: string, cards: either(tuple(cardId), tuple(cardId, cardId)) }),
  'theme/rename': struct({ theme: themeId, name: string }),
  'theme/merge': struct({ from: themeId, into: themeId }),
  'clarify/ping': struct({ card: cardId }),
  'mood/log': struct({ mood: oneOf(MOODS) }),
  'moods/close': none,
  'health/set': struct({ statements: array(string) }),
  // No player field, as for the wrap-up reads: a score is always the sender's own.
  'health/score': struct({ statement: id<StatementId>(), score: oneOf(SCORES) }),
  'health/close': none,
  'phase/advance': none,
  'phase/back': none,
  'timer/set': struct({ durationMs: number }),
  'timer/pause': none,
  'timer/resume': none,
  'timer/extend': struct({ ms: number }),
  'room/purpose': struct({ text: string }),
  'room/icebreaker': struct({ text: string }),
  'room/close': none,
  'agenda/set': struct({ minutes: phaseMinutes }),
  'rules/set': struct({ rules: voteRules }),
  'format/set': struct({ format: oneOf(FORMAT_IDS) }),
  'previous/set': struct({ items: array(struct({ text: string, ownerHint: string, due: string, kind: optional(oneOf(TODO_KINDS)), waited: optional(number) })) }),
  'previous/mark': struct({ id: id<PrevId>(), status: prevStatus }),
  'vote/cast': struct({ theme: themeId }),
  'vote/take': struct({ theme: themeId }),
  'voting/close': none,
  'topic/start': struct({ theme: themeId }),
  'topic/extend': struct({ ms: number }),
  'topic/end': none,
  'topic/note': struct({ theme: themeId, text: string }),
  // No player field: the sender raises their own hand, and an extra field is dropped like any other.
  'hand/raise': none,
  'hand/lower': struct({ player: playerId }),
  'action/draft': struct({ outcome: string, kind: optional(outcomeKind), owner: optional(actionOwner), due: optional(actionDue), plant: optional(boolean) }),
  'action/edit': struct({
    id: actionId,
    patch: struct({
      kind: optional(outcomeKind),
      outcome: optional(string),
      owner: optional(actionOwner),
      due: optional(actionDue),
      link: optional(string),
      progress: optional(progress),
    }),
  }),
  'action/plant': struct({ id: actionId, progress: optional(progress) }),
  'action/remove': struct({ id: actionId }),
  // No player field: the vote and the rating are always the sender's own.
  'confidence/vote': struct({ action: actionId, score: oneOf(SCORES) }),
  'confidence/close': none,
  'rating/give': struct({ score: oneOf(SCORES) }),
  'rating/close': none,
  'nudge/dismiss': none,
  'next/set': struct({ player: nullable(playerId) }),
  'next/spin': none,
  'crystal/place': struct({ card: cardId }),
  'crystal/clear': none,
  'retro/finish': struct({ header: string }),
  'facilitator/handover': struct({ to: playerId }),
  'player/remove': struct({ player: playerId }),
  'authors/reveal': none,
};

type Rows = typeof PLAYER_EVENT_ROWS;

export const playerEvent: Codec<PlayerEvent> = {
  decode: (v) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return FAIL;
    const type: unknown = (v as { type?: unknown }).type;
    // hasOwn, not `in`: "constructor" or "__proto__" as a type is unknown, not a table hit.
    if (typeof type !== 'string' || !Object.hasOwn(PLAYER_EVENT_ROWS, type)) return FAIL;
    const payload = PLAYER_EVENT_ROWS[type as PlayerEventType].decode(v);
    // The Equal checks below make this cast sound: each row's output is exactly its payload type.
    return payload === FAIL ? FAIL : ({ type, ...payload } as PlayerEvent);
  },
};

type MustBeNever<T extends never> = T;
/** Each key named in a failure is a row that disagrees with types.ts. */
type MissingRows = Exclude<PlayerEventType, keyof Rows>;
type ExtraRows = Exclude<keyof Rows, PlayerEventType>;
type MismatchedRows = {
  [K in PlayerEventType]: Equal<Out<Rows[K & keyof Rows]>, PlayerEventMap[K]> extends true ? never : K;
}[PlayerEventType];
// Exported only so noUnusedLocals keeps the checks.
export type RowChecks = [MustBeNever<MissingRows>, MustBeNever<ExtraRows>, MustBeNever<MismatchedRows>];
