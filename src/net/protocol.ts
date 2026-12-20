// The wire contract between the browser and the room server, imported by
// src/net/room.ts and server/core.ts. This file is the only place socket data
// is parsed or serialised (retro event bodies through retroCodecs.ts). Unknown
// `type` values parse to null and are dropped, so an additive message never
// breaks an older peer during deploy skew: the Worker deploys on merge, the
// site deploys by hand.

import type { PlayerView } from '../retro/project';
import { parseInitials } from '../retro/rules';
import { PHASES, type CardId, type Initials, type PlayerEvent, type PlayerId, type Rejection } from '../retro/types';
import type { ToyRef } from '../toys/model';
import type { Vec3 } from '../world/vec3';
import { FAIL, id } from './codec';
import { playerEvent } from './retroCodecs';

declare const brand: unique symbol;
type Brand<T, B extends string> = T & { readonly [brand]: B };

/**
 * 22 base64url characters, exactly 128 bits (D3): the first 16 bytes of SHA-256 of the room's
 * facilitator token. The ID is the commitment to the token, so the server stores no hash of it.
 */
export type RoomId = Brand<string, 'RoomId'>;
/** The secret in the facilitator link: 16 random bytes, base64url. Never stored server-side. */
export type FacToken = Brand<string, 'FacToken'>;
/** 16 random bytes, base64url: one browser's secret for one room, kept in localStorage. Never stored server-side. */
export type PlayerToken = Brand<string, 'PlayerToken'>;

/** The T32 presets from art/house-head/spec.json, in preset order 1 to 16. */
export const PALETTE = [
  '#F9E08B', '#F7B6C8', '#A8E6C4', '#C9B8F0',
  '#FBC49A', '#A9D8F5', '#F4A6A6', '#B9E3A0',
  '#FFD6A5', '#BDE0FE', '#E4C1F9', '#FFC8DD',
  '#CDEAC0', '#FDE2E4', '#A0E7E5', '#D7C4A3',
] as const;
export type Colour = (typeof PALETTE)[number];

/** The T32 preset name of each PALETTE colour, used as its accessible name. */
export const PALETTE_NAMES: Readonly<Record<Colour, string>> = {
  '#F9E08B': 'butter', '#F7B6C8': 'pink', '#A8E6C4': 'mint', '#C9B8F0': 'lavender',
  '#FBC49A': 'peach', '#A9D8F5': 'sky', '#F4A6A6': 'coral', '#B9E3A0': 'lime',
  '#FFD6A5': 'apricot', '#BDE0FE': 'baby blue', '#E4C1F9': 'lilac', '#FFC8DD': 'bubblegum',
  '#CDEAC0': 'sage', '#FDE2E4': 'blush', '#A0E7E5': 'aqua', '#D7C4A3': 'sand',
};

export const NAME_MAX = 24;
/** join and pos. */
const CLIENT_FRAME_MAX = 512;
/**
 * event frames. Covers a long previous/set paste and any text field at its
 * reducer limit with every character escaped. Checked on the raw string before
 * JSON.parse on the server, and before send on the client.
 */
export const EVENT_FRAME_MAX = 16_384;
/** Views are the large frames. Workers caps a WebSocket message at 1 MiB. */
const SERVER_FRAME_MAX = 1_048_576;
const COORD_MAX = 1e4;

/** One player's body on the island. `ry` is yaw in radians. */
export interface Pose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly ry: number;
  readonly moving: boolean;
}

export type PlayerPose = Pose & { readonly id: PlayerId };

/** Who someone is. Changes only on join and leave, never per tick. */
export interface Player {
  readonly id: PlayerId;
  readonly name: string;
  readonly colour: Colour;
}

/** crypto.randomUUID(), minted by the client so a retry after a lost ack reuses it. */
export type EventId = Brand<string, 'EventId'>;

/**
 * Why a toy request failed. Every failed grab is `toy-unavailable`, whether the id is a
 * draft, unknown, on the crystal, held or in the air, so a grab cannot probe for
 * unrevealed cards (D5).
 */
export type ToyRejection =
  | { readonly code: 'toys-off' }
  | { readonly code: 'toy-unavailable' }
  | { readonly code: 'hands-full' }
  | { readonly code: 'not-holding' }
  /** Too fast, too far from the holder's last pose, or no pose yet. */
  | { readonly code: 'bad-throw' }
  /**
   * Every failed player grab or climb: the target is you, busy (typing, on the board,
   * respawning or in flight), carried, just released, in your own stack, or the stack is full.
   */
  | { readonly code: 'player-unavailable' }
  /** A throw or set-down from someone whose head carries nobody, or naming a rider that is not the top. */
  | { readonly code: 'not-carrying' };

export type WireReason = Rejection | { readonly code: 'malformed' } | ToyRejection;

/** One player riding on another's head (T41). Stacks are chains of these. */
export interface WireRider {
  readonly rider: PlayerId;
  readonly mount: PlayerId;
}

/** One toy away from its place. Names who holds it, never who wrote it (D5). */
export type WireCarry =
  | { readonly at: 'held'; readonly toy: ToyRef; readonly holder: PlayerId }
  | {
      readonly at: 'thrown';
      readonly toy: ToyRef;
      readonly from: Vec3;
      readonly v: Vec3;
      readonly land: Vec3;
      readonly flightMs: number;
      readonly wet: boolean;
      /** Milliseconds since release when the server encoded the frame, so clients need no shared clock. */
      readonly elapsed: number;
    };

/**
 * Why a join got no session. Every refusal closes the socket. `room-closed` also covers a room
 * that was never created: the two cannot be told apart without a tombstone. `replaced` goes to
 * the older socket when the same token joins again. `free` lists, in palette order, the colours
 * the same join would be admitted with.
 */
export type Refusal =
  | { readonly reason: 'room-full' }
  | { readonly reason: 'room-closed' }
  | { readonly reason: 'removed' }
  | { readonly reason: 'replaced' }
  | { readonly reason: 'colour-taken'; readonly free: readonly Colour[] };

/** A stop on the island, as a point on the ground plane. */
export interface Point {
  readonly x: number;
  readonly z: number;
}

export type ClientMessage =
  /** A returning token ignores `name`, `initials` and `colour`: the room keeps what it admitted first. */
  | {
      readonly type: 'join';
      readonly token: PlayerToken;
      readonly name: string;
      readonly initials: Initials;
      readonly colour: Colour;
    }
  | ({ readonly type: 'pos' } & Pose)
  | { readonly type: 'event'; readonly id: EventId; readonly event: PlayerEvent }
  /** Sent after join on every socket open by a client holding the facilitator link. */
  | { readonly type: 'claim'; readonly id: EventId; readonly facToken: FacToken }
  /** Facilitator only: teleport everyone to the current phase's stop. Not a reducer event. */
  | { readonly type: 'gather'; readonly id: EventId }
  /** Pick up a toy. First grab wins. */
  | { readonly type: 'grab'; readonly id: EventId; readonly toy: ToyRef }
  /** Let go of what you hold; it returns home. Empty hands ack. */
  | { readonly type: 'drop'; readonly id: EventId }
  /** Throw what you hold. The server computes where it lands. */
  | { readonly type: 'throw'; readonly id: EventId; readonly from: Vec3; readonly v: Vec3 }
  /** Facilitator only: the dock kill flag. Off sends every toy home and refuses grabs. */
  | { readonly type: 'grabbing'; readonly id: EventId; readonly on: boolean }
  /** Lift a player onto your head, with their whole stack. Covered by the grabbing flag. */
  | { readonly type: 'grabPlayer'; readonly id: EventId; readonly target: PlayerId }
  /** Throw the top of your stack. `target` names it, so a stale throw is refused rather than throwing someone else. */
  | { readonly type: 'throwPlayer'; readonly id: EventId; readonly target: PlayerId; readonly v: Vec3 }
  /** Set the top of your stack down in front of you. */
  | { readonly type: 'release'; readonly id: EventId; readonly target: PlayerId }
  /** Wriggle off whoever carries you, taking anyone above you along. */
  | { readonly type: 'struggle'; readonly id: EventId }
  /** Land on the roof of the top of a stack and ride it. */
  | { readonly type: 'climb'; readonly id: EventId; readonly onto: PlayerId }
  /**
   * Whether this player may be grabbed: sent on every change and on every socket open.
   * Busy means typing, on the board, respawning, in flight or just landed. Unknown counts as busy.
   */
  | { readonly type: 'busy'; readonly busy: boolean };

export type ServerMessage =
  /** Reply to your own join: who you are, the full roster with you in it, and the current stop to stand at. */
  | { readonly type: 'welcome'; readonly you: PlayerId; readonly players: readonly Player[]; readonly spawn: Point }
  /** Tells everyone already in the room who arrived, so snapshots never repeat names. */
  | { readonly type: 'joined'; readonly player: Player }
  /** `t` is the server's Date.now() at the tick. Every posed player, not a diff. */
  | { readonly type: 'snapshot'; readonly t: number; readonly players: readonly PlayerPose[] }
  | { readonly type: 'left'; readonly id: PlayerId }
  | ({ readonly type: 'refused' } & Refusal)
  | { readonly type: 'ack'; readonly id: EventId }
  | { readonly type: 'reject'; readonly id: EventId; readonly reason: WireReason }
  /** Gather: move your body to this point. Every joined connection gets the same frame. */
  | { readonly type: 'teleport'; readonly x: number; readonly z: number }
  /**
   * `version` counts views sent on this connection, from 1. Never room-wide: a
   * room-wide counter would tell a viewer how many events happened that it cannot see (D5).
   */
  | { readonly type: 'view'; readonly version: number; readonly view: PlayerView }
  /**
   * Someone asked the author of this card to say more. Sent only to the author's
   * connections and never names the asker (D5). The card is null until authors are revealed.
   */
  | { readonly type: 'nudge'; readonly cardId: CardId | null }
  /**
   * The whole room's toy state, identical for every connection, sorted by toy id. Sent at
   * most once per tick when it changed, and once to each joiner.
   */
  | {
      readonly type: 'toys';
      readonly on: boolean;
      readonly carried: readonly WireCarry[];
      /** Sorted by rider id; absent when nobody rides anybody. */
      readonly riders?: readonly WireRider[];
    }
  /**
   * An impulse for one player's body (T41, D11): a throw, a set-down or a wriggle hop.
   * Sent to everyone; only that player's own client applies it, simulating its own flight.
   */
  | { readonly type: 'launch'; readonly player: PlayerId; readonly v: Vec3 };

/**
 * What the server can receive. `malformed` is an event envelope with a readable
 * id whose body failed to decode; it is not a ClientMessage, so encode() cannot produce one.
 */
export type Inbound = ClientMessage | { readonly type: 'malformed'; readonly id: EventId };

const FINAL_REFUSALS: readonly string[] = ['room-full', 'room-closed', 'removed', 'replaced'] satisfies readonly Exclude<
  Refusal['reason'],
  'colour-taken'
>[];

/** Typed as a Record over every code, so a new Rejection fails to compile until it is listed. */
const REASON_CODES: Readonly<Record<WireReason['code'], true>> = {
  'room-closed': true, 'not-a-player': true, 'wrong-actor': true, 'not-facilitator': true,
  'wrong-phase': true, 'no-next-phase': true, 'no-previous-phase': true, 'invalid-text': true,
  'invalid-date': true, 'invalid-duration': true, 'no-such-card': true, 'card-locked': true, 'no-such-theme': true,
  'no-such-action': true, 'no-such-previous': true, 'no-such-player': true, 'nothing-to-reveal': true, 'no-batch-yet': true,
  'batch-too-small': true, 'not-finishable': true, 'pebbles-spent': true, 'no-pebble-there': true, 'moods-closed': true,
  'voting-closed': true, 'voting-open': true, 'not-on-agenda': true, 'not-plantable': true, 'owner-not-present': true, 'nobody-to-pick': true,
  'timer-state': true, 'no-topic': true, 'room-full': true, 'colour-taken': true, removed: true,
  'self-target': true, 'too-many-previous': true, 'theme-capped': true, 'rules-locked': true, 'invalid-rules': true, malformed: true,
  'toys-off': true, 'toy-unavailable': true, 'hands-full': true, 'not-holding': true, 'bad-throw': true,
  'player-unavailable': true, 'not-carrying': true,
};

type Fields = Record<string, unknown>;

const cardId = id<CardId>();

function parseFrame(raw: unknown, maxLength: number): Fields | null {
  if (typeof raw !== 'string' || raw.length > maxLength) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Fields) : null;
  } catch {
    return null;
  }
}

function coord(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < COORD_MAX ? v : null;
}

function pose(f: Fields): Pose | null {
  const x = coord(f.x), y = coord(f.y), z = coord(f.z), ry = coord(f.ry);
  if (x === null || y === null || z === null || ry === null || typeof f.moving !== 'boolean') return null;
  return { x, y, z, ry, moving: f.moving };
}

function isColour(v: unknown): v is Colour {
  return typeof v === 'string' && (PALETTE as readonly string[]).includes(v);
}

/** Trimmed, control characters removed, 1 to NAME_MAX characters; otherwise null. */
export function cleanName(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const name = v.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return name.length >= 1 && [...name].length <= NAME_MAX ? name : null;
}

export function isPlayerId(v: unknown): v is PlayerId {
  return typeof v === 'string' && /^[A-Za-z0-9_-]{12}$/.test(v);
}

function player(v: unknown): Player | null {
  if (typeof v !== 'object' || v === null) return null;
  const f = v as Fields;
  const name = cleanName(f.name);
  return isPlayerId(f.id) && name !== null && isColour(f.colour) ? { id: f.id, name, colour: f.colour } : null;
}

function playerPose(v: unknown): PlayerPose | null {
  if (typeof v !== 'object' || v === null) return null;
  const f = v as Fields;
  const p = pose(f);
  return isPlayerId(f.id) && p ? { id: f.id, ...p } : null;
}

function all<T>(v: unknown, each: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(v)) return null;
  const out: T[] = [];
  for (const item of v) {
    const parsed = each(item);
    if (parsed === null) return null;
    out.push(parsed);
  }
  return out;
}

export function isEventId(v: unknown): v is EventId {
  return typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}

function eventMessage(f: Fields): Inbound | null {
  if (!isEventId(f.id)) return null;
  const event = playerEvent.decode(f.event);
  return event === FAIL ? { type: 'malformed', id: f.id } : { type: 'event', id: f.id, event };
}

/**
 * Server boundary. Null for anything oversized or unknown. Copies only known
 * fields. Frames over 512 characters parse only as `event`, up to EVENT_FRAME_MAX.
 */
export function parseClientMessage(raw: unknown): Inbound | null {
  if (typeof raw !== 'string') return null;
  const f = parseFrame(raw, EVENT_FRAME_MAX);
  if (!f) return null;
  if (f.type === 'event') return eventMessage(f);
  if (raw.length > CLIENT_FRAME_MAX) return null;
  switch (f.type) {
    case 'join': {
      const name = cleanName(f.name);
      const initials = typeof f.initials === 'string' ? parseInitials(f.initials) : null;
      return typeof f.token === 'string' && isPlayerToken(f.token) && name !== null && initials !== null && isColour(f.colour)
        ? { type: 'join', token: f.token, name, initials, colour: f.colour }
        : null;
    }
    case 'pos': {
      const p = pose(f);
      return p ? { type: 'pos', ...p } : null;
    }
    case 'claim':
      return isEventId(f.id) && typeof f.facToken === 'string' && isFacToken(f.facToken)
        ? { type: 'claim', id: f.id, facToken: f.facToken }
        : null;
    case 'gather':
      return isEventId(f.id) ? { type: 'gather', id: f.id } : null;
    case 'grab': {
      const toy = toyRef(f.toy);
      return isEventId(f.id) && toy ? { type: 'grab', id: f.id, toy } : null;
    }
    case 'drop':
      return isEventId(f.id) ? { type: 'drop', id: f.id } : null;
    case 'throw': {
      const from = vec3(f.from), v = vec3(f.v);
      return isEventId(f.id) && from && v ? { type: 'throw', id: f.id, from, v } : null;
    }
    case 'grabbing':
      return isEventId(f.id) && typeof f.on === 'boolean' ? { type: 'grabbing', id: f.id, on: f.on } : null;
    case 'grabPlayer':
      return isEventId(f.id) && isPlayerId(f.target) ? { type: 'grabPlayer', id: f.id, target: f.target } : null;
    case 'throwPlayer': {
      const v = vec3(f.v);
      return isEventId(f.id) && isPlayerId(f.target) && v ? { type: 'throwPlayer', id: f.id, target: f.target, v } : null;
    }
    case 'release':
      return isEventId(f.id) && isPlayerId(f.target) ? { type: 'release', id: f.id, target: f.target } : null;
    case 'struggle':
      return isEventId(f.id) ? { type: 'struggle', id: f.id } : null;
    case 'climb':
      return isEventId(f.id) && isPlayerId(f.onto) ? { type: 'climb', id: f.id, onto: f.onto } : null;
    case 'busy':
      return typeof f.busy === 'boolean' ? { type: 'busy', busy: f.busy } : null;
    default:
      return null;
  }
}

function toyRef(v: unknown): ToyRef | null {
  if (typeof v !== 'object' || v === null) return null;
  const f = v as Fields;
  const card = cardId.decode(f.id);
  return f.kind === 'card' && card !== FAIL ? { kind: 'card', id: card } : null;
}

function vec3(v: unknown): Vec3 | null {
  if (typeof v !== 'object' || v === null) return null;
  const f = v as Fields;
  const x = coord(f.x), y = coord(f.y), z = coord(f.z);
  return x !== null && y !== null && z !== null ? { x, y, z } : null;
}

function wireCarry(v: unknown): WireCarry | null {
  if (typeof v !== 'object' || v === null) return null;
  const f = v as Fields;
  const toy = toyRef(f.toy);
  if (!toy) return null;
  if (f.at === 'held') return isPlayerId(f.holder) ? { at: 'held', toy, holder: f.holder } : null;
  if (f.at !== 'thrown') return null;
  const from = vec3(f.from), vel = vec3(f.v), land = vec3(f.land);
  const flightMs = coord(f.flightMs), elapsed = coord(f.elapsed);
  return from && vel && land && flightMs !== null && elapsed !== null && typeof f.wet === 'boolean'
    ? { at: 'thrown', toy, from, v: vel, land, flightMs, wet: f.wet, elapsed }
    : null;
}

function wireRider(v: unknown): WireRider | null {
  if (typeof v !== 'object' || v === null) return null;
  const f = v as Fields;
  return isPlayerId(f.rider) && isPlayerId(f.mount) && f.rider !== f.mount ? { rider: f.rider, mount: f.mount } : null;
}

/** An entry this client cannot read (a toy kind from a newer server) is skipped, not fatal. */
function toysMessage(f: Fields): ServerMessage | null {
  if (typeof f.on !== 'boolean' || !Array.isArray(f.carried)) return null;
  const carried: WireCarry[] = [];
  for (const item of f.carried) {
    const c = wireCarry(item);
    if (c) carried.push(c);
  }
  if (f.riders === undefined) return { type: 'toys', on: f.on, carried };
  const riders = all(f.riders, wireRider);
  return riders ? { type: 'toys', on: f.on, carried, riders } : null;
}

/** Client boundary. Same rules on every field the client reads. */
export function parseServerMessage(raw: unknown): ServerMessage | null {
  const f = parseFrame(raw, SERVER_FRAME_MAX);
  if (!f) return null;
  switch (f.type) {
    case 'welcome': {
      const players = all(f.players, player);
      const spawn = point(f.spawn);
      return isPlayerId(f.you) && players && spawn ? { type: 'welcome', you: f.you, players, spawn } : null;
    }
    case 'joined': {
      const p = player(f.player);
      return p ? { type: 'joined', player: p } : null;
    }
    case 'snapshot': {
      const players = all(f.players, playerPose);
      return typeof f.t === 'number' && Number.isFinite(f.t) && players ? { type: 'snapshot', t: f.t, players } : null;
    }
    case 'left':
      return isPlayerId(f.id) ? { type: 'left', id: f.id } : null;
    case 'refused':
      return refusal(f);
    case 'ack':
      return isEventId(f.id) ? { type: 'ack', id: f.id } : null;
    case 'reject':
      return isEventId(f.id) && isReason(f.reason) ? { type: 'reject', id: f.id, reason: f.reason } : null;
    case 'teleport': {
      const p = point(f);
      return p ? { type: 'teleport', ...p } : null;
    }
    case 'view':
      return Number.isSafeInteger(f.version) && (f.version as number) >= 1 && isView(f.view)
        ? { type: 'view', version: f.version as number, view: f.view }
        : null;
    case 'nudge': {
      if (f.cardId === null) return { type: 'nudge', cardId: null };
      const card = cardId.decode(f.cardId);
      return card === FAIL ? null : { type: 'nudge', cardId: card };
    }
    case 'toys':
      return toysMessage(f);
    case 'launch': {
      const v = vec3(f.v);
      return isPlayerId(f.player) && v ? { type: 'launch', player: f.player, v } : null;
    }
    default:
      return null;
  }
}

function point(v: unknown): Point | null {
  if (typeof v !== 'object' || v === null) return null;
  const f = v as Fields;
  const x = coord(f.x), z = coord(f.z);
  return x !== null && z !== null ? { x, z } : null;
}

function refusal(f: Fields): ServerMessage | null {
  if (f.reason === 'colour-taken') {
    const free = all(f.free, (c) => (isColour(c) ? c : null));
    return free && free.length > 0 ? { type: 'refused', reason: 'colour-taken', free } : null;
  }
  return typeof f.reason === 'string' && FINAL_REFUSALS.includes(f.reason)
    ? ({ type: 'refused', reason: f.reason } as ServerMessage)
    : null;
}

// Reasons and views are checked shallowly, then trusted: they come from our own
// server in this repo, and the hostile direction (events) is decoded in full.
function isReason(v: unknown): v is WireReason {
  if (typeof v !== 'object' || v === null) return false;
  const code = (v as Fields).code;
  return typeof code === 'string' && Object.hasOwn(REASON_CODES, code);
}

function isView(v: unknown): v is PlayerView {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const f = v as Fields;
  const you = f.you as Fields | null | undefined;
  return (
    typeof you === 'object' && you !== null && isPlayerId(you.id) &&
    (PHASES as readonly unknown[]).includes(f.phase)
  );
}

const round = (v: number) => Math.round(v * 100) / 100;
const roundPose = (p: Pose): Pose => ({ x: round(p.x), y: round(p.y), z: round(p.z), ry: round(p.ry), moving: p.moving });
const roundVec = (p: Vec3): Vec3 => ({ x: round(p.x), y: round(p.y), z: round(p.z) });
const roundCarry = (c: WireCarry): WireCarry =>
  c.at === 'held'
    ? c
    : { ...c, from: roundVec(c.from), v: roundVec(c.v), land: roundVec(c.land), flightMs: Math.round(c.flightMs), elapsed: Math.round(c.elapsed) };

/** The only serialiser. Rounds pose numbers to 2 decimals to keep frames small. */
export function encode(msg: ClientMessage | ServerMessage): string {
  switch (msg.type) {
    case 'pos':
      return JSON.stringify({ type: 'pos', ...roundPose(msg) });
    case 'snapshot':
      return JSON.stringify({ type: 'snapshot', t: msg.t, players: msg.players.map((p) => ({ id: p.id, ...roundPose(p) })) });
    case 'throw':
      return JSON.stringify({ type: 'throw', id: msg.id, from: roundVec(msg.from), v: roundVec(msg.v) });
    case 'toys':
      return JSON.stringify({
        type: 'toys',
        on: msg.on,
        carried: msg.carried.map(roundCarry),
        ...(msg.riders?.length ? { riders: msg.riders } : {}),
      });
    case 'throwPlayer':
      return JSON.stringify({ type: 'throwPlayer', id: msg.id, target: msg.target, v: roundVec(msg.v) });
    case 'launch':
      return JSON.stringify({ type: 'launch', player: msg.player, v: roundVec(msg.v) });
    default:
      return JSON.stringify(msg);
  }
}

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomBase64url(byteCount: number): string {
  return base64url(crypto.getRandomValues(new Uint8Array(byteCount)));
}

/** 22 base64url characters whose last one carries only 2 data bits, so exactly 128 bits. */
const BITS_128 = /^[A-Za-z0-9_-]{21}[AQgw]$/;

export function isRoomId(s: string): s is RoomId {
  return BITS_128.test(s);
}

/** The truncation rule both sides share; each brings its own SHA-256 of the facilitator token. */
export function roomIdFromDigest(digest: Uint8Array): RoomId {
  return base64url(digest.slice(0, 16)) as RoomId;
}

/** The room a facilitator token creates and facilitates. Web Crypto, so it runs in the browser and in node. */
export async function roomIdOf(facToken: FacToken): Promise<RoomId> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(facToken));
  return roomIdFromDigest(new Uint8Array(digest));
}

export function isFacToken(s: string): s is FacToken {
  return BITS_128.test(s);
}

export function newFacToken(): FacToken {
  return randomBase64url(16) as FacToken;
}

export function isPlayerToken(s: string): s is PlayerToken {
  return BITS_128.test(s);
}

export function newPlayerToken(): PlayerToken {
  return randomBase64url(16) as PlayerToken;
}

/** The body of the HTTP request that creates a room: `{"facToken":"..."}`. Null when malformed. */
export function parseCreateRequest(raw: string): FacToken | null {
  const f = parseFrame(raw, CLIENT_FRAME_MAX);
  return f && typeof f.facToken === 'string' && isFacToken(f.facToken) ? f.facToken : null;
}

export function encodeCreateRequest(facToken: FacToken): string {
  return JSON.stringify({ facToken });
}

/** 12 random base64url characters: player ids and every id the reducer mints through Ctx.ids. */
export function newEntityId(): string {
  return randomBase64url(9);
}


export function newEventId(): EventId {
  return crypto.randomUUID() as EventId;
}

/** encode() for an event, or null when the frame would exceed EVENT_FRAME_MAX. */
export function encodeEvent(id: EventId, event: PlayerEvent): string | null {
  const frame = encode({ type: 'event', id, event });
  return frame.length > EVENT_FRAME_MAX ? null : frame;
}
