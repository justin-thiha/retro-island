import { createHash } from 'node:crypto';
import {
  FORMATS_PROTOCOL,
  MIN_PROTOCOL,
  newEntityId,
  parseClientMessage,
  parseCreateRequest,
  roomIdFromDigest,
  type ClientMessage,
  type EventId,
  type FacToken,
  type Player,
  type PlayerPose,
  type PlayerToken,
  type Point,
  type Pose,
  type Refusal,
  type RoomCheck,
  type RoomId,
  type ServerMessage,
  type WireReason,
} from '../src/net/protocol';
import { snapshotPending } from '../src/retro/rules';
import type { CardId, PlayerId } from '../src/retro/types';
import { PHASE_STOP, STOPS } from '../src/world/ground/stops';
import { decodeRecord, encodeRecord } from './record';
import { RetroAuthority } from './retro';
import { TOY_REQUEST_TYPES, ToyAuthority, type Body, type ToyRequest } from './toys';

/** partyserver's Connection.id. Never leaves the server. */
export type ConnId = string;

/**
 * Fully resolved: the shell encodes `msg` once and sends it to each listed
 * connection. A per-recipient message (T06 projections) is one Delivery per
 * connection, so the shell never changes shape.
 */
export interface Delivery {
  readonly to: readonly ConnId[];
  readonly msg: ServerMessage;
  /** Close these connections after sending. Their later disconnect is a no-op. */
  readonly close?: true;
}

/**
 * What the shell must make durable before it sends anything. Exactly one per
 * Step, so a save and a wipe can never both be asked for. Every save re-arms
 * the alarm, which also heals a changed TTL or a lost alarm.
 */
export type Persist =
  | { readonly kind: 'none' }
  | { readonly kind: 'save'; readonly record: string; readonly alarmAt: number }
  | { readonly kind: 'wipe' };

export interface Step {
  readonly persist: Persist;
  readonly out: readonly Delivery[];
}

export type CreateStatus = 201 | 200 | 400 | 403;

export const TICK_MS = 100;

/** A `pos` arriving sooner than this after the last accepted one is dropped: 10 Hz with 10 ms of jitter allowance. */
export const POS_MIN_GAP_MS = 90;

export const DEFAULT_ROOM_TTL_MS = 86_400_000;

/** The ROOM_TTL_MS binding, or the default for a typo: it can never make a room immortal or expire it at once. */
export function roomTtl(raw: string | undefined): number {
  const ms = Number(raw);
  return Number.isSafeInteger(ms) && ms > 0 ? ms : DEFAULT_ROOM_TTL_MS;
}

const NONE: Persist = { kind: 'none' };
const nothing: Step = { persist: NONE, out: [] };

interface Session {
  readonly player: Player;
  /** The id this connection's own token derives. It differs from player.id once the facilitator link resumed that player. */
  readonly own: PlayerId;
  /** The join's protocol number: what this page can read. */
  readonly protocol: number;
  pose: Pose | null;
  lastPosAt: number | null;
  /** Grabbable only once its client says so (T41): an older client cannot follow a carrier. */
  busy: boolean;
  /** The last view sent on this connection, encoded; a byte-identical projection is not resent. */
  lastView: string | null;
  viewVersion: number;
}

interface OpenRoom {
  readonly createdAt: number;
  readonly retro: RetroAuthority;
  readonly toys: ToyAuthority;
  /** RoomRecord.claimants and RoomRecord.resumed. Neither ever goes in a server message. */
  readonly claimants: Set<PlayerId>;
  readonly resumed: Map<PlayerId, PlayerId>;
}

type Join = Extract<ClientMessage, { type: 'join' }>;

export interface RoomCoreOptions {
  readonly roomId: RoomId;
  readonly ttlMs: number;
  readonly ids?: () => string;
  readonly random?: () => number;
}

const sha256 = (s: string) => createHash('sha256').update(s).digest();

/** The room a facilitator token belongs to: the same rule as protocol.roomIdOf, synchronously. */
export function roomIdOfSync(facToken: FacToken): RoomId {
  return roomIdFromDigest(sha256(facToken));
}

/**
 * A player's stable id in one room: the first 9 bytes of SHA-256(roomId:token),
 * base64url. One-way, so the id on the wire reveals nothing of the token, and a
 * token yields different ids in different rooms.
 */
export function playerIdOf(roomId: RoomId, token: PlayerToken): PlayerId {
  // 9 bytes are exactly 12 base64url characters, so slicing the encoding is slicing the bytes.
  return createHash('sha256').update(`${roomId}:${token}`).digest('base64url').slice(0, 12) as PlayerId;
}

const TOY_REQUESTS: ReadonlySet<string> = new Set<string>(TOY_REQUEST_TYPES);
const isToyRequest = (msg: { readonly type: string }): msg is ToyRequest => TOY_REQUESTS.has(msg.type);

const reject = (conn: ConnId, id: EventId, reason: WireReason): Step => ({
  persist: NONE,
  out: [{ to: [conn], msg: { type: 'reject', id, reason } }],
});

const refuse = (conn: ConnId, refusal: Refusal): Step => ({
  persist: NONE,
  out: [{ to: [conn], msg: { type: 'refused', ...refusal }, close: true }],
});

function samePose(a: Pose, b: Pose): boolean {
  return a.x === b.x && a.y === b.y && a.z === b.z && a.ry === b.ry && a.moving === b.moving;
}

export class RoomCore {
  private room: OpenRoom | null = null;
  /** Joined connections only. A socket that has not sent a valid join is invisible. */
  private readonly sessions = new Map<ConnId, Session>();
  private dirty = false;

  constructor(private readonly options: RoomCoreOptions) {}

  /**
   * onStart. No record, or an expired one: wipe, which also clears the name
   * partyserver writes on every wake, so an unknown room's storage stays empty.
   * Otherwise restore, mark every present player away (no socket survives a
   * restart), and save, which re-arms the alarm.
   */
  load(stored: string | null, now: number): Step {
    this.sessions.clear();
    this.room = null;
    if (stored === null) return { persist: { kind: 'wipe' }, out: [] };
    const record = decodeRecord(stored);
    if (now >= record.createdAt + this.options.ttlMs) return { persist: { kind: 'wipe' }, out: [] };
    const { format, drafts } = record.retro;
    // Refreshes are not saved, so the saved counts and their time would say whether and about when a hidden card was
    // last written (D5). Count again; the first tick stamps the time.
    const pendingSnapshot = { ...snapshotPending(format, drafts, now), at: null };
    const retro = new RetroAuthority(this.authorityOptions(), { ...record.retro, pendingSnapshot });
    retro.markAllAway(now);
    this.room = {
      createdAt: record.createdAt,
      retro,
      toys: new ToyAuthority(record.extras),
      claimants: new Set(record.claimants),
      resumed: new Map(Object.entries(record.resumed) as [PlayerId, PlayerId][]),
    };
    return { persist: this.save(this.room), out: [] };
  }

  /**
   * HTTP create. A token that does not derive this room's ID is refused, so
   * only the facilitator's own secret can create the room. Idempotent: a
   * retried create of an open room answers 200 and writes nothing.
   */
  create(body: string, now: number): { readonly status: CreateStatus; readonly step: Step } {
    const facToken = parseCreateRequest(body);
    if (facToken === null) return { status: 400, step: nothing };
    if (roomIdOfSync(facToken) !== this.options.roomId) return { status: 403, step: nothing };
    if (this.room) return { status: 200, step: nothing };
    this.room = { createdAt: now, retro: new RetroAuthority(this.authorityOptions()), toys: new ToyAuthority(), claimants: new Set(), resumed: new Map() };
    return { status: 201, step: { persist: this.save(this.room), out: [] } };
  }

  /** HTTP GET, for the join screen. Anyone with the room id may ask, so it answers no names and no counts. */
  check(): RoomCheck {
    return { open: this.room !== null, taken: this.room?.retro.taken() ?? [] };
  }

  /**
   * join below MIN_PROTOCOL: refused `outdated` before any other check, so an old page always
   * learns to reload; a join above PROTOCOL is a newer page and is admitted. A join below
   * FORMATS_PROTOCOL is refused `outdated` too by a room on any format but classic, before it
   * takes a player or a socket, and format/set ends the sessions it leaves behind the same way.
   * join: refused (closing the socket) or admitted with welcome, joined to the
   * rest and views. A new socket for the same player displaces the old one, which
   * is closed first, so its later disconnect is a no-op. It is told `replaced`
   * when the same browser joined again, `reclaimed` when another one did. A tab
   * that reconnects by itself never takes its player back from another connected browser:
   * it is the one told `reclaimed`.
   * malformed event: reject malformed. accepted event: views, then ack to the
   * sender; an accepted clarify/ping also nudges the card author's conns
   * between the two, and changes no view. accepted room/close: wipe, ack to the closer, then room-closed to
   * everyone. duplicate event: ack, nothing applied. rejected: reject.
   * claim: accepted iff the token derives this room's ID, and then the facilitator
   * link brings a new browser back as this player.
   * gather from the facilitator: teleport to every conn, ack.
   */
  receive(conn: ConnId, raw: unknown, now: number): Step {
    const msg = parseClientMessage(raw);
    if (!msg) return nothing;
    const session = this.sessions.get(conn);

    if (msg.type === 'join') {
      if (msg.protocol < MIN_PROTOCOL) return refuse(conn, { reason: 'outdated' });
      if (session) return nothing;
      if (!this.room) return refuse(conn, { reason: 'room-closed' });
      if (!this.readable(this.room, msg.protocol)) return refuse(conn, { reason: 'outdated' });
      return this.join(this.room, conn, msg, now);
    }

    const room = this.room;
    if (!session || !room) return nothing;
    const { retro } = room;
    if (msg.type === 'malformed') return reject(conn, msg.id, { code: 'malformed' });
    if (msg.type === 'claim') {
      if (roomIdOfSync(msg.facToken) !== this.options.roomId) return reject(conn, msg.id, { code: 'not-facilitator' });
      const refused = retro.claim(session.player.id, now);
      if (refused) return reject(conn, msg.id, refused);
      room.claimants.add(session.player.id);
      return { persist: this.save(room), out: [...this.views(), { to: [conn], msg: { type: 'ack', id: msg.id } }] };
    }
    if (msg.type === 'gather') {
      const view = retro.view(session.player.id);
      if (view.closed) return reject(conn, msg.id, { code: 'room-closed' });
      if (!view.you.isFacilitator) return reject(conn, msg.id, { code: 'not-facilitator' });
      // Stacks come apart first, so no client follows a mount that is teleporting away.
      room.toys.dismountAll();
      const toys = room.toys.takeChange(now);
      return {
        persist: NONE,
        out: [
          ...(toys ? [{ to: [...this.sessions.keys()], msg: toys }] : []),
          { to: [...this.sessions.keys()], msg: { type: 'teleport', ...this.stop() } },
          { to: [conn], msg: { type: 'ack', id: msg.id } },
        ],
      };
    }
    if (isToyRequest(msg)) {
      const state = retro.snapshot();
      if (state.closed) return reject(conn, msg.id, { code: 'room-closed' });
      const r = room.toys.receive(msg, { player: session.player.id, pose: session.pose, retro: state, now, body: (p) => this.bodyOf(p) });
      if (r.kind === 'rejected') return reject(conn, msg.id, r.reason);
      // Raise hand switched off: the queue empties in this step, so every view drops it with the toys frame.
      const lowered = msg.type === 'extras' && !room.toys.has('raiseHand') && retro.clearHands(now);
      const all = [...this.sessions.keys()];
      const toys = r.flush ? room.toys.takeChange(now) : null;
      return {
        persist: r.persistBeforeAck || lowered ? this.save(room) : NONE,
        out: [
          // The frame that unmounts a player goes before its launch, so its client never re-mounts after flying.
          ...(toys ? [{ to: all, msg: toys }] : []),
          ...(r.launches ?? []).map((l): Delivery => ({ to: all, msg: { type: 'launch', player: l.player, v: l.v } })),
          ...(r.reaction ? [{ to: all, msg: { type: 'reaction' as const, ...r.reaction } }] : []),
          ...(lowered ? this.views() : []),
          { to: [conn], msg: { type: 'ack', id: msg.id } },
        ],
      };
    }
    if (msg.type === 'busy') {
      session.busy = msg.busy;
      return nothing;
    }
    if (msg.type === 'event') {
      // T67's extras gate, checked here because the reducer knows nothing of the toys layer.
      if (msg.event.type === 'hand/raise' && !room.toys.has('raiseHand')) return reject(conn, msg.id, { code: 'toys-off' });
      const result = retro.submit(session.player.id, msg.id, msg.event, now);
      switch (result.kind) {
        case 'accepted': {
          const ack: Delivery = { to: [conn], msg: { type: 'ack', id: msg.id } };
          if (msg.event.type === 'room/close') return this.wipe([ack]);
          const ended =
            msg.event.type === 'player/remove' ? this.endSession(msg.event.player, 'removed')
            : msg.event.type === 'format/set' ? this.endUnreadable(room, now)
            : [];
          room.toys.reconcile(retro.snapshot(), now);
          const nudge = msg.event.type === 'clarify/ping' ? this.nudge(retro, msg.event.card) : [];
          return { persist: this.save(room), out: [...ended, ...this.views(), ...nudge, ack] };
        }
        case 'duplicate':
          return { persist: NONE, out: [{ to: [conn], msg: { type: 'ack', id: msg.id } }] };
        case 'rejected':
          return reject(conn, msg.id, result.reason);
      }
    }

    if (msg.type !== 'pos') return nothing;
    if (session.lastPosAt !== null && now - session.lastPosAt < POS_MIN_GAP_MS) return nothing;
    session.lastPosAt = now;
    const pose: Pose = { x: msg.x, y: msg.y, z: msg.z, ry: msg.ry, moving: msg.moving };
    if (!session.pose || !samePose(session.pose, pose)) {
      session.pose = pose;
      this.dirty = true;
    }
    return nothing;
  }

  /** Idempotent: an unknown, replaced or removed connection yields nothing. The player stays in the retro, away. */
  disconnect(conn: ConnId, now: number): Step {
    const session = this.sessions.get(conn);
    const room = this.room;
    if (!session || !room) return nothing;
    this.sessions.delete(conn);
    room.retro.leave(session.player.id, now);
    room.toys.release(session.player.id);
    const rest = [...this.sessions.keys()];
    const out = rest.length ? [{ to: rest, msg: { type: 'left', id: session.player.id } } as Delivery, ...this.views()] : [];
    return { persist: this.save(room), out };
  }

  /** The alarm. It is only a hint: the record's createdAt decides. Early, it re-arms. */
  expire(now: number): Step {
    if (!this.room) return { persist: { kind: 'wipe' }, out: [] };
    if (now < this.room.createdAt + this.options.ttlMs) return { persist: this.save(this.room), out: [] };
    return this.wipe([]);
  }

  /**
   * The asker gets the same ack whoever the author is and whether they are here. Until authors
   * are revealed the author is told of one of their cards, not which: their screen may be shared.
   */
  private nudge(retro: RetroAuthority, cardId: CardId): Delivery[] {
    const author = retro.authorOf(cardId);
    const to = [...this.sessions].filter(([, s]) => s.player.id === author).map(([c]) => c);
    return to.length ? [{ to, msg: { type: 'nudge', cardId: retro.snapshot().authorsRevealed ? cardId : null } }] : [];
  }

  /**
   * One complete snapshot to every joined connection when anything moved since
   * the last tick, any toy change, then the views whose stepped pending counts
   * changed, if the retro's refresh came due. A refresh is not saved: the snapshot is derived
   * from drafts, which every write saves, and after a restart the first tick
   * refreshes.
   */
  tick(now: number): Delivery[] {
    if (this.sessions.size === 0 || !this.room) return [];
    const out = this.positions(now);
    const toys = this.room.toys.takeChange(now);
    if (toys) out.push({ to: [...this.sessions.keys()], msg: toys });
    if (this.room.retro.tick(now)) out.push(...this.views());
    return out;
  }

  private positions(now: number): Delivery[] {
    if (!this.dirty) return [];
    this.dirty = false;
    const players: PlayerPose[] = [];
    for (const s of this.sessions.values()) if (s.pose) players.push({ id: s.player.id, ...s.pose });
    return [{ to: [...this.sessions.keys()], msg: { type: 'snapshot', t: now, players } }];
  }

  /** The shell runs its interval only while this is true. */
  get occupied(): boolean {
    return this.sessions.size > 0;
  }

  /**
   * Who a browser is. One that already resumed a player stays that player, link or no link. One the
   * room knows, removed included, stays itself: a teammate opening the backup link takes the role by
   * claiming, never another person's cards (D5). Only a browser new to the room resumes through the link,
   * and only while one player has claimed with it: once two have, the link no longer says which of them this is.
   */
  private playerFor(room: OpenRoom, own: PlayerId, facToken: FacToken | undefined): PlayerId {
    const resumed = room.resumed.get(own);
    if (resumed !== undefined) return resumed;
    const { players } = room.retro.snapshot();
    if (facToken === undefined || roomIdOfSync(facToken) !== this.options.roomId || players.some((p) => p.id === own)) return own;
    const holders = players.filter((p) => room.claimants.has(p.id) && p.status !== 'removed');
    return holders.length === 1 ? holders[0]!.id : own;
  }

  private join(room: OpenRoom, conn: ConnId, msg: Join, now: number): Step {
    const own = playerIdOf(this.options.roomId, msg.token);
    const id = this.playerFor(room, own, msg.facToken);
    const old = this.connOf(id);
    const elsewhere = old !== undefined && this.sessions.get(old)?.own !== own;
    if (elsewhere && msg.reconnect) return refuse(conn, { reason: 'reclaimed' });
    const admission = room.retro.admit(id, msg.name, msg.initials, msg.colour, now);
    if (!admission.ok) return refuse(conn, admission.refusal);
    if (id !== own) room.resumed.set(own, id);
    const out: Delivery[] = [];
    if (old !== undefined) {
      this.sessions.delete(old);
      room.toys.release(id);
      out.push({ to: [old], msg: { type: 'refused', reason: elsewhere ? 'reclaimed' : 'replaced' }, close: true });
    }
    const others = [...this.sessions.keys()];
    this.sessions.set(conn, { player: admission.player, own, protocol: msg.protocol, pose: null, lastPosAt: null, busy: true, lastView: null, viewVersion: 0 });
    // A newcomer to a still room would otherwise never receive anyone's position.
    this.dirty = true;
    const players = [...this.sessions.values()].map((s) => s.player);
    out.push({ to: [conn], msg: { type: 'welcome', you: id, players, spawn: this.stop() } });
    // A replacement is already in everyone's roster.
    if (others.length && old === undefined) out.push({ to: others, msg: { type: 'joined', player: admission.player } });
    return { persist: this.save(room), out: [...out, ...this.views(), { to: [conn], msg: room.toys.frame(now) }] };
  }

  private bodyOf(player: PlayerId): Body | null {
    for (const s of this.sessions.values()) if (s.player.id === player) return { pose: s.pose, busy: s.busy };
    return null;
  }

  private connOf(player: PlayerId): ConnId | undefined {
    for (const [conn, s] of this.sessions) if (s.player.id === player) return conn;
    return undefined;
  }

  private stop(): Point {
    const { x, z } = STOPS[PHASE_STOP[this.room!.retro.snapshot().phase]];
    return { x, z };
  }

  /** Whether a page of this protocol can draw the room. */
  private readable(room: OpenRoom, protocol: number): boolean {
    return protocol >= FORMATS_PROTOCOL || room.retro.snapshot().format.id === 'classic';
  }

  /** Pages the room's new format would crash are told to reload. Their players step away and come back as themselves. */
  private endUnreadable(room: OpenRoom, now: number): Delivery[] {
    const old = [...this.sessions.values()].filter((s) => !this.readable(room, s.protocol));
    return old.flatMap(({ player }) => {
      room.retro.leave(player.id, now);
      return this.endSession(player.id, 'outdated');
    });
  }

  /** Their connection is told why, then closed by the shell. */
  private endSession(player: PlayerId, reason: 'removed' | 'outdated'): Delivery[] {
    const conn = this.connOf(player);
    if (conn === undefined) return [];
    this.sessions.delete(conn);
    this.room?.toys.release(player);
    const rest = [...this.sessions.keys()];
    const out: Delivery[] = [{ to: [conn], msg: { type: 'refused', reason }, close: true }];
    if (rest.length) out.push({ to: rest, msg: { type: 'left', id: player } });
    return out;
  }

  private wipe(first: Delivery[]): Step {
    const conns = [...this.sessions.keys()];
    this.room = null;
    this.sessions.clear();
    const out = conns.length ? [...first, { to: conns, msg: { type: 'refused', reason: 'room-closed' }, close: true } as Delivery] : first;
    return { persist: { kind: 'wipe' }, out };
  }

  /** Every change to the retro saves the whole record: one key, so a replayed write converges. */
  private save(room: OpenRoom): Persist {
    const retro = room.retro.snapshot();
    return {
      kind: 'save',
      record: encodeRecord({
        v: 1,
        createdAt: room.createdAt,
        retro,
        extras: room.toys.extras,
        claimants: [...room.claimants],
        resumed: Object.fromEntries(room.resumed),
      }),
      alarmAt: room.createdAt + this.options.ttlMs,
    };
  }

  /**
   * One Delivery per connection whose projection changed since the last one it
   * was sent. An unchanged viewer gets no frame, so a frame's arrival never
   * signals an event the viewer cannot see (D5 timing).
   */
  private views(): Delivery[] {
    if (!this.room) return [];
    const out: Delivery[] = [];
    for (const [conn, s] of this.sessions) {
      const view = this.room.retro.view(s.player.id);
      const encoded = JSON.stringify(view);
      if (encoded === s.lastView) continue;
      s.lastView = encoded;
      s.viewVersion += 1;
      out.push({ to: [conn], msg: { type: 'view', version: s.viewVersion, view } });
    }
    return out;
  }

  private authorityOptions() {
    return { ids: this.options.ids ?? newEntityId, random: this.options.random ?? Math.random };
  }
}
