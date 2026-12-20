import type { ClientMessage, Pose, ToyRejection, WireCarry, WireRider } from '../src/net/protocol';
import type { PlayerId, Rejection, RetroState } from '../src/retro/types';
import { island, land, speed, THROW_REACH, THROW_SPEED_MAX } from '../src/toys/arc';
import { blocksGrab, type Carry, handPoint, spotAt, type ToyKey, type ToyKind, type ToyRef, toyKey } from '../src/toys/model';
import {
  baseOf,
  MAX_STACK,
  mountOf,
  PLAYER_THROW_SPEED_MAX,
  REGRAB_GRACE_MS,
  riderOf,
  setDownVelocity,
  stackSize,
  THROWN_GRACE_MS,
  topOf,
  wriggleVelocity,
} from '../src/toys/stack';
import type { Vec3 } from '../src/world/vec3';

export const TOY_REQUEST_TYPES = ['grab', 'drop', 'throw', 'grabbing', 'grabPlayer', 'throwPlayer', 'release', 'struggle', 'climb'] as const;
export type ToyRequest = Extract<ClientMessage, { type: (typeof TOY_REQUEST_TYPES)[number] }>;
type ToysFrame = {
  readonly type: 'toys';
  readonly on: boolean;
  readonly carried: readonly WireCarry[];
  readonly riders?: readonly WireRider[];
};

/** A connected player's body as the room last heard it. */
export interface Body {
  readonly pose: Pose | null;
  /** Typing, on the board, respawning, in flight or just landed, as its own client reports. */
  readonly busy: boolean;
}

export interface ToyContext {
  readonly player: PlayerId;
  readonly pose: Pose | null;
  readonly retro: RetroState;
  readonly now: number;
  /** Null for a player with no open connection. */
  readonly body: (player: PlayerId) => Body | null;
}

/** An impulse for one player's own client to apply. */
export interface Launch {
  readonly player: PlayerId;
  readonly v: Vec3;
}

export type ToyResult =
  | {
      readonly kind: 'ok';
      readonly persistBeforeAck: boolean;
      /** Player carries change bodies on other clients, so their frame goes out now rather than on the next tick. */
      readonly flush?: true;
      readonly launches?: readonly Launch[];
    }
  | { readonly kind: 'rejected'; readonly reason: ToyRejection | Extract<Rejection, { code: 'not-facilitator' }> };

/** Feet to feet, from the grabber's last pose: the aim reach plus a tick of walking. */
export const PLAYER_GRAB_REACH = 6;
/** A climber's last pose within this of the roof it climbs, across the ground plane. */
export const CLIMB_REACH = 3;

interface ServerKindRules {
  readonly carriable: (ref: ToyRef, retro: RetroState) => boolean;
  readonly socketed: (ref: ToyRef, retro: RetroState) => boolean;
}

const SERVER_KINDS: Readonly<Record<ToyKind, ServerKindRules>> = {
  card: {
    carriable: (ref, retro) => retro.revealed.some((c) => c.id === ref.id),
    socketed: (ref, retro) => retro.crystal === ref.id,
  },
};

const hidingGrabOrder = ([a]: [ToyKey, Carry], [b]: [ToyKey, Carry]) => (a < b ? -1 : a > b ? 1 : 0);

const OK: ToyResult = { kind: 'ok', persistBeforeAck: false };
const FLUSH = { kind: 'ok', persistBeforeAck: false, flush: true } as const satisfies ToyResult;
const planar = (a: Pose, b: Pose) => Math.hypot(a.x - b.x, a.z - b.z);
const no = (reason: Extract<ToyResult, { kind: 'rejected' }>['reason']): ToyResult => ({ kind: 'rejected', reason });

export class ToyAuthority {
  private readonly carried = new Map<ToyKey, Carry>();
  /** Rider to mount (T41). */
  private readonly riders = new Map<PlayerId, PlayerId>();
  private readonly graceUntil = new Map<PlayerId, number>();
  private revision = 0;
  private sentRevision = 0;

  constructor(private on = true) {}

  get grabbing(): boolean {
    return this.on;
  }

  receive(msg: ToyRequest, ctx: ToyContext): ToyResult {
    this.prune(ctx.now);
    switch (msg.type) {
      case 'grabbing': {
        if (ctx.retro.facilitator !== ctx.player) return no({ code: 'not-facilitator' });
        if (msg.on === this.on) return OK;
        this.on = msg.on;
        if (!msg.on) {
          this.carried.clear();
          this.riders.clear();
        }
        this.revision++;
        return { kind: 'ok', persistBeforeAck: true };
      }
      case 'grab': {
        if (!this.on) return no({ code: 'toys-off' });
        const held = this.holdOf(ctx.player);
        const key = toyKey(msg.toy);
        if (held === key) return OK;
        if (held !== null || riderOf(this.riders, ctx.player) !== null) return no({ code: 'hands-full' });
        const rules = SERVER_KINDS[msg.toy.kind];
        const carry = this.carried.get(key);
        if (!rules.carriable(msg.toy, ctx.retro) || rules.socketed(msg.toy, ctx.retro) || (carry && blocksGrab(carry, ctx.now))) {
          return no({ code: 'toy-unavailable' });
        }
        this.carried.set(key, { at: 'held', toy: msg.toy, holder: ctx.player });
        this.revision++;
        return OK;
      }
      case 'drop': {
        const held = this.holdOf(ctx.player);
        if (held !== null) {
          this.carried.delete(held);
          this.revision++;
        }
        return OK;
      }
      case 'throw': {
        const held = this.holdOf(ctx.player);
        if (held === null) return no({ code: 'not-holding' });
        const hand = ctx.pose && handPoint(ctx.pose);
        const reach = hand ? Math.hypot(msg.from.x - hand.x, msg.from.y - hand.y, msg.from.z - hand.z) : Infinity;
        const toy = this.carried.get(held)!.toy;
        if (speed(msg.v) > THROW_SPEED_MAX || reach > THROW_REACH) return no({ code: 'bad-throw' });
        const t = { from: msg.from, v: msg.v };
        this.carried.set(held, { at: 'thrown', toy, throw: t, landing: land(t, island), thrownAt: ctx.now });
        this.revision++;
        return OK;
      }
      case 'grabPlayer':
        return this.grabPlayer(msg.target, ctx);
      case 'throwPlayer':
      case 'release': {
        const top = this.topRider(ctx.player);
        if (top === null || top !== msg.target) return no({ code: 'not-carrying' });
        if (msg.type === 'throwPlayer' && speed(msg.v) > PLAYER_THROW_SPEED_MAX) return no({ code: 'bad-throw' });
        const v = msg.type === 'throwPlayer' ? msg.v : setDownVelocity(ctx.pose?.ry ?? 0);
        this.unmount(top, ctx.now + (msg.type === 'throwPlayer' ? THROWN_GRACE_MS : REGRAB_GRACE_MS));
        return { ...FLUSH, launches: [{ player: top, v }] };
      }
      case 'struggle': {
        if (mountOf(this.riders, ctx.player) === null) return OK;
        this.unmount(ctx.player, ctx.now + REGRAB_GRACE_MS);
        return { ...FLUSH, launches: [{ player: ctx.player, v: wriggleVelocity(ctx.pose?.ry ?? 0) }] };
      }
      case 'climb':
        return this.climb(msg.onto, ctx);
    }
  }

  /**
   * The grabber stands on the ground with empty hands; the target is somebody
   * else, connected, not busy, not on anyone's head, out of its grace, and near.
   * The target's whole stack comes along, up to MAX_STACK.
   */
  private grabPlayer(target: PlayerId, ctx: ToyContext): ToyResult {
    if (!this.on) return no({ code: 'toys-off' });
    const me = ctx.player;
    if (mountOf(this.riders, target) === me) return OK;
    if (this.holdOf(me) !== null || riderOf(this.riders, me) !== null) return no({ code: 'hands-full' });
    const body = ctx.body(target);
    const unavailable =
      target === me ||
      mountOf(this.riders, me) !== null ||
      !body ||
      body.busy ||
      mountOf(this.riders, target) !== null ||
      (this.graceUntil.get(target) ?? -Infinity) > ctx.now ||
      stackSize(this.riders, target) + 1 > MAX_STACK ||
      !ctx.pose ||
      !body.pose ||
      planar(ctx.pose, body.pose) > PLAYER_GRAB_REACH;
    if (unavailable) return no({ code: 'player-unavailable' });
    this.riders.set(target, me);
    this.revision++;
    return FLUSH;
  }

  /**
   * A climber lands on the roof of `onto`, which must be the top of its stack,
   * not part of the climber's own stack, and under a base that is not busy.
   * The climber needs no grace check: it chose to ride.
   */
  private climb(onto: PlayerId, ctx: ToyContext): ToyResult {
    if (!this.on) return no({ code: 'toys-off' });
    const me = ctx.player;
    if (mountOf(this.riders, me) === onto) return OK;
    const target = ctx.body(onto);
    const base = baseOf(this.riders, onto);
    const unavailable =
      onto === me ||
      mountOf(this.riders, me) !== null ||
      !target ||
      topOf(this.riders, onto) !== onto ||
      base === me ||
      ctx.body(base)?.busy !== false ||
      stackSize(this.riders, onto) + stackSize(this.riders, me) > MAX_STACK ||
      !ctx.pose ||
      !target.pose ||
      planar(ctx.pose, target.pose) > CLIMB_REACH;
    if (unavailable) return no({ code: 'player-unavailable' });
    this.riders.set(me, onto);
    this.revision++;
    return FLUSH;
  }

  private topRider(player: PlayerId): PlayerId | null {
    if (mountOf(this.riders, player) !== null || riderOf(this.riders, player) === null) return null;
    return topOf(this.riders, player);
  }

  private unmount(player: PlayerId, graceUntil: number): void {
    this.riders.delete(player);
    this.graceUntil.set(player, graceUntil);
    this.revision++;
  }

  /** Nobody rides anybody: the gather teleport moves every body on its own. */
  dismountAll(): void {
    if (this.riders.size === 0) return;
    this.riders.clear();
    this.revision++;
  }

  /**
   * A player left. Whatever they held goes home, they come off whoever carried
   * them, and whoever rode on them falls (with anyone above).
   */
  release(player: PlayerId): void {
    const held = this.holdOf(player);
    if (held !== null) {
      this.carried.delete(held);
      this.revision++;
    }
    const rider = riderOf(this.riders, player);
    if (rider !== null) this.riders.delete(rider);
    if (this.riders.delete(player) || rider !== null) this.revision++;
    this.graceUntil.delete(player);
  }

  reconcile(retro: RetroState): void {
    for (const [key, carry] of this.carried) {
      const rules = SERVER_KINDS[carry.toy.kind];
      if (rules.carriable(carry.toy, retro) && !rules.socketed(carry.toy, retro)) continue;
      this.carried.delete(key);
      this.revision++;
    }
  }

  frame(now: number): ToysFrame {
    this.prune(now);
    const carried = [...this.carried.entries()]
      .sort(hidingGrabOrder)
      .map(([, c]): WireCarry =>
        c.at === 'held'
          ? { at: 'held', toy: c.toy, holder: c.holder }
          : {
              at: 'thrown',
              toy: c.toy,
              from: c.throw.from,
              v: c.throw.v,
              land: c.landing.at,
              flightMs: c.landing.ms,
              wet: c.landing.wet,
              elapsed: now - c.thrownAt,
            },
      );
    const riders = [...this.riders].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([rider, mount]) => ({ rider, mount }));
    return {
      type: 'toys',
      on: this.on,
      carried,
      ...(riders.length ? { riders } : {}),
    };
  }

  takeChange(now: number): ToysFrame | null {
    if (this.revision === this.sentRevision) return null;
    this.sentRevision = this.revision;
    return this.frame(now);
  }

  private prune(now: number): void {
    for (const [key, carry] of this.carried) if (spotAt(carry, now).at === 'gone') this.carried.delete(key);
  }

  private holdOf(player: PlayerId): ToyKey | null {
    for (const [key, c] of this.carried) if (c.at === 'held' && c.holder === player) return key;
    return null;
  }
}
