import type { PlayerId } from '../retro/types';
import type { Extras } from '../toys/extras';
import type { Carry, ToyRef } from '../toys/model';
import type { ReactionCounts } from '../toys/reactions';
import type { Riders } from '../toys/stack';
import type { ServerMessage, WireCarry } from './protocol';

export interface ToyState {
  /** The room's extras (T67). Null until the first toys frame: a server without toys never sends one. */
  readonly extras: Extras | null;
  readonly carried: readonly Carry[];
  /** Who rides on whose head (T41), rider to mount. */
  readonly riders: Riders;
  /** The board's reaction totals (T68), or null while there are none. */
  readonly reactions: ReactionCounts | null;
}

type ToysMessage = Extract<ServerMessage, { type: 'toys' }>;

const EMPTY: ToyState = { extras: null, carried: [], riders: new Map(), reactions: null };

export function toCarry(w: WireCarry, localNow: number): Carry {
  if (w.at === 'held') return w;
  return {
    at: 'thrown',
    toy: w.toy,
    throw: { from: w.from, v: w.v },
    landing: { at: w.land, ms: w.flightMs, wet: w.wet },
    thrownAt: localNow - w.elapsed,
  };
}

export function heldBy(state: ToyState, player: PlayerId | null): ToyRef | null {
  for (const c of state.carried) if (c.at === 'held' && c.holder === player) return c.toy;
  return null;
}

export class ToyStore {
  private state: ToyState = EMPTY;
  private readonly listeners = new Set<() => void>();

  receive(msg: ToysMessage, localNow: number): void {
    this.state = {
      extras: msg.extras,
      carried: msg.carried.map((c) => toCarry(c, localNow)),
      riders: new Map((msg.riders ?? []).map((r) => [r.rider, r.mount])),
      reactions: msg.reactionCounts ?? null,
    };
    for (const l of this.listeners) l();
  }

  get = (): ToyState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
}
