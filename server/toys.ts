import type { ClientMessage, Pose, ToyRejection, WireCarry, WireRider } from '../src/net/protocol';
import type { PlayerId, Rejection, RetroState } from '../src/retro/types';
import { island, land, speed, THROW_REACH, THROW_SPEED_MAX } from '../src/toys/arc';
import { DEFAULT_EXTRAS, type Extra, type Extras, sameExtras } from '../src/toys/extras';
import { blocksGrab, type Carry, handPoint, KINDS, spotAt, type ToyKey, type ToyKind, type ToyRef, toyKey } from '../src/toys/model';
import { REACTION_GAP_MS, REACTION_STEP_MS, REACTIONS, type Reaction, type ReactionCounts, type ReactionTarget, reactionTarget, sameTarget } from '../src/toys/reactions';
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
import { PHASE_STOP, type StopId } from '../src/world/ground/stops';
import type { Vec3 } from '../src/world/vec3';

export const TOY_REQUEST_TYPES = ['grab', 'drop', 'throw', 'extras', 'grabPlayer', 'throwPlayer', 'release', 'struggle', 'climb', 'react'] as const;
export type ToyRequest = Extract<ClientMessage, { type: (typeof TOY_REQUEST_TYPES)[number] }>;
type ToysFrame = {
  readonly type: 'toys';
  readonly extras: Extras;
  readonly carried: readonly WireCarry[];
  readonly riders?: readonly WireRider[];
  readonly reactionCounts?: ReactionCounts;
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
      /** Shown over its sender's head on every client at once. A reaction on the board never sets it. */
      readonly reaction?: { readonly player: PlayerId; readonly reaction: Reaction };
    }
  | { readonly kind: 'rejected'; readonly reason: ToyRejection | Extract<Rejection, { code: 'not-facilitator' | 'no-topic' }> };

/** Feet to feet, from the grabber's last pose: the aim reach plus a tick of walking. */
export const PLAYER_GRAB_REACH = 6;
/** A climber's last pose within this of the roof it climbs, across the ground plane. */
export const CLIMB_REACH = 3;

interface ServerKindRules {
  readonly carriable: (ref: ToyRef, retro: RetroState) => boolean;
  readonly socketed: (ref: ToyRef, retro: RetroState) => boolean;
}

const ALWAYS_LOOSE: ServerKindRules = { carriable: () => true, socketed: () => false };

const SERVER_KINDS: Readonly<Record<ToyKind, ServerKindRules>> = {
  card: {
    carriable: (ref, retro) => retro.revealed.some((c) => c.id === ref.id),
    socketed: (ref, retro) => retro.crystal === ref.id,
  },
  ball: ALWAYS_LOOSE,
  plane: ALWAYS_LOOSE,
};

/**
 * A toy that never goes home by itself ages without end, and clients refuse a number that large
 * (coord in protocol.ts). Once it has landed its age says nothing more, so it stops there.
 */
function wireElapsed(c: Extract<Carry, { at: 'thrown' }>, now: number): number {
  const elapsed = now - c.thrownAt;
  return KINDS[c.toy.kind].lingerMs === Infinity ? Math.min(elapsed, c.landing.ms) : elapsed;
}

const hidingGrabOrder = ([a]: [ToyKey, Carry], [b]: [ToyKey, Carry]) => (a < b ? -1 : a > b ? 1 : 0);

const stepOf = (now: number) => Math.floor(now / REACTION_STEP_MS);
/** In REACTIONS order, so the frame never says which came first. */
const inOrder = (counts: ReadonlyMap<Reaction, number>): ReactionCounts['counts'] =>
  Object.fromEntries(REACTIONS.flatMap((r) => (counts.has(r) ? [[r, counts.get(r)]] : [])));

const OK: ToyResult = { kind: 'ok', persistBeforeAck: false };
const FLUSH = { kind: 'ok', persistBeforeAck: false, flush: true } as const satisfies ToyResult;
const planar = (a: Pose, b: Pose) => Math.hypot(a.x - b.x, a.z - b.z);
const no = (reason: Extract<ToyResult, { kind: 'rejected' }>['reason']): ToyResult => ({ kind: 'rejected', reason });

export class ToyAuthority {
  private readonly carried = new Map<ToyKey, Carry>();
  /** Rider to mount (T41). */
  private readonly riders = new Map<PlayerId, PlayerId>();
  private readonly graceUntil = new Map<PlayerId, number>();
  /** Each player's last accepted reaction. release() leaves it: a reconnect or a second tab would get round the limit. */
  private readonly reactedAt = new Map<PlayerId, number>();
  /**
   * `waiting` joins `counts`, all of it at once, when step `due` begins. `opened` is the step the target came up in:
   * that one is cut short, so its reactions wait out the next one too and never narrow the first count to a moment.
   */
  private reactions: { readonly target: ReactionTarget; readonly opened: number; readonly counts: Map<Reaction, number>; waiting: Reaction[]; due: number } | null = null;
  /** The stop the retro was at when the ball was last thrown. */
  private ballThrownAt: StopId | null = null;
  private revision = 0;
  private sentRevision = 0;

  constructor(private current: Extras = DEFAULT_EXTRAS) {}

  /** The room's whole set, for saving. */
  get extras(): Extras {
    return this.current;
  }

  /** Whether an extra is on: T69 checks raiseHand here before its reducer events. */
  has(extra: Extra): boolean {
    return this.current[extra];
  }

  receive(msg: ToyRequest, ctx: ToyContext): ToyResult {
    this.prune(ctx.now);
    switch (msg.type) {
      case 'extras':
        return this.switchExtras(msg.extras, ctx);
      case 'grab': {
        if (!this.current[KINDS[msg.toy.kind].extra]) return no({ code: 'toys-off' });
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
        const toy = this.carried.get(held)!.toy;
        const hand = ctx.pose && handPoint(ctx.pose, toy.kind);
        const reach = hand ? Math.hypot(msg.from.x - hand.x, msg.from.y - hand.y, msg.from.z - hand.z) : Infinity;
        if (speed(msg.v) > THROW_SPEED_MAX || reach > THROW_REACH) return no({ code: 'bad-throw' });
        const t = { from: msg.from, v: msg.v };
        this.carried.set(held, { at: 'thrown', toy, throw: t, landing: land(t, island), thrownAt: ctx.now });
        if (toy.kind === 'ball') this.ballThrownAt = PHASE_STOP[ctx.retro.phase];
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
      case 'react':
        return this.react(msg.reaction, msg.on, ctx);
    }
  }

  /** One place per press: over the head now, or into the count at the end of the step. Both would tie the sender to the card (D5). */
  private react(reaction: Reaction, on: 'head' | 'board', { player, retro, now }: ToyContext): ToyResult {
    if (!this.current.emotes) return no({ code: 'toys-off' });
    if (now - (this.reactedAt.get(player) ?? -Infinity) < REACTION_GAP_MS) return no({ code: 'too-soon' });
    if (on === 'head') {
      this.reactedAt.set(player, now);
      return { kind: 'ok', persistBeforeAck: false, reaction: { player, reaction } };
    }
    const target = reactionTarget(retro);
    if (target === null) return no({ code: 'no-topic' });
    this.reactedAt.set(player, now);
    this.countWaiting(now);
    // A room back from storage has a target and no counts.
    const counted = this.reactions ?? this.openReactions(target, now);
    counted.waiting.push(reaction);
    counted.due = Math.max(stepOf(now) + 1, counted.opened + 2);
    return OK;
  }

  private openReactions(target: ReactionTarget, now: number) {
    return (this.reactions = { target, opened: stepOf(now), counts: new Map<Reaction, number>(), waiting: [] as Reaction[], due: 0 });
  }

  /** The retro or the extra changed: counts belong to one topic or card, and go with it. */
  private followTarget(retro: RetroState, now: number): void {
    const target = this.current.emotes ? reactionTarget(retro) : null;
    if (sameTarget(this.reactions?.target ?? null, target)) return;
    this.dropReactions();
    if (target !== null) this.openReactions(target, now);
  }

  /** Steps follow the clock, not the first reaction in them, so when a count moves says nothing about when anyone reacted. */
  private countWaiting(now: number): void {
    const r = this.reactions;
    if (r === null || r.waiting.length === 0 || stepOf(now) < r.due) return;
    for (const reaction of r.waiting) r.counts.set(reaction, (r.counts.get(reaction) ?? 0) + 1);
    r.waiting = [];
    this.revision++;
  }

  private dropReactions(): void {
    if (this.reactions === null) return;
    // Nobody has heard of the waiting ones, so dropping only those sends nothing.
    if (this.reactions.counts.size > 0) this.revision++;
    this.reactions = null;
  }

  /**
   * The grabber stands on the ground with empty hands; the target is somebody
   * else, connected, not busy, not on anyone's head, out of its grace, and near.
   * The target's whole stack comes along, up to MAX_STACK.
   */
  private grabPlayer(target: PlayerId, ctx: ToyContext): ToyResult {
    if (!this.current.throwPlayers) return no({ code: 'toys-off' });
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
    if (!this.current.throwPlayers) return no({ code: 'toys-off' });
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

  /**
   * Facilitator only. A patch that changes nothing acks without a save. Switching an extra off
   * sends home every toy it switches (KINDS), held, flying or lying, and throwPlayers sets every
   * rider down in front of its mount, with the same grace as a release. emotes drops the board's counts.
   */
  private switchExtras(patch: Partial<Extras>, ctx: ToyContext): ToyResult {
    if (ctx.retro.facilitator !== ctx.player) return no({ code: 'not-facilitator' });
    const next: Extras = { ...this.current, ...patch };
    if (sameExtras(next, this.current)) return OK;
    this.current = next;
    this.revision++;
    for (const [key, carry] of this.carried) if (!next[KINDS[carry.toy.kind].extra]) this.carried.delete(key);
    this.followTarget(ctx.retro, ctx.now);
    const launches: Launch[] = [];
    if (!next.throwPlayers) {
      for (const [rider, mount] of [...this.riders]) {
        launches.push({ player: rider, v: setDownVelocity(ctx.body(mount)?.pose?.ry ?? 0) });
        this.unmount(rider, ctx.now + REGRAB_GRACE_MS);
      }
    }
    return { kind: 'ok', persistBeforeAck: true, flush: true, ...(launches.length ? { launches } : {}) };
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

  /**
   * The retro changed. A toy it no longer allows goes home, and so does a ball nobody holds once
   * the retro has moved to another stop, so one lost behind a wall is only lost until then.
   */
  reconcile(retro: RetroState, now: number): void {
    this.followTarget(retro, now);
    for (const [key, carry] of this.carried) {
      const rules = SERVER_KINDS[carry.toy.kind];
      const leftBehind = carry.at === 'thrown' && carry.toy.kind === 'ball' && this.ballThrownAt !== PHASE_STOP[retro.phase];
      if (rules.carriable(carry.toy, retro) && !rules.socketed(carry.toy, retro) && !leftBehind) continue;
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
              elapsed: wireElapsed(c, now),
            },
      );
    const riders = [...this.riders].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([rider, mount]) => ({ rider, mount }));
    return {
      type: 'toys',
      extras: this.current,
      carried,
      ...(riders.length ? { riders } : {}),
      ...(this.reactions?.counts.size ? { reactionCounts: { target: this.reactions.target, counts: inOrder(this.reactions.counts) } } : {}),
    };
  }

  takeChange(now: number): ToysFrame | null {
    this.countWaiting(now);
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
