import { PALETTE, type Colour, type EventId, type Player, type Refusal } from '../src/net/protocol';
import { initialState } from '../src/retro/initial';
import { project, type PlayerView } from '../src/retro/project';
import { reduce } from '../src/retro/reduce';
import type { CardId, Ctx, Initials, PlayerEvent, PlayerId, Rejection, RetroEvent, RetroState } from '../src/retro/types';

export type Admission =
  /** `player` carries the name and colour the room holds, which for a returning id are the ones it first joined with. */
  | { readonly ok: true; readonly player: Player }
  | { readonly ok: false; readonly refusal: Refusal };

export type Submission =
  | { readonly kind: 'accepted' }
  | { readonly kind: 'duplicate' }
  | { readonly kind: 'rejected'; readonly reason: Rejection };

export interface RetroAuthorityOptions {
  readonly ids: () => string;
  readonly random: () => number;
}

export const RECENT_IDS = 200;

class RecentIds {
  private readonly ids = new Set<EventId>();

  has(id: EventId): boolean {
    return this.ids.has(id);
  }

  add(id: EventId): void {
    this.ids.add(id);
    if (this.ids.size > RECENT_IDS) this.ids.delete(this.ids.values().next().value!);
  }
}

export class RetroAuthority {
  private state: RetroState;
  /** In memory only: an eviction forgets it, and the client never retries an id across sockets. */
  private readonly seen = new Map<PlayerId, RecentIds>();

  /** `state` comes from a stored record; a new room starts from initialState(). */
  constructor(
    private readonly options: RetroAuthorityOptions,
    state: RetroState = initialState(),
  ) {
    this.state = state;
  }

  /**
   * player/join as the room. On colour-taken, `free` is each palette colour the
   * same join would be admitted with. Nobody becomes facilitator by joining.
   */
  admit(player: PlayerId, name: string, initials: Initials, colour: Colour, now: number): Admission {
    const join = (c: Colour) =>
      reduce(this.state, { type: 'player/join', player, name, initials, colour: c }, { kind: 'room' }, this.ctx(now));
    const r = join(colour);
    if (r.ok) {
      this.state = r.value;
      const p = r.value.players.find((q) => q.id === player)!;
      return { ok: true, player: { id: player, name: p.name, colour: p.colour as Colour } };
    }
    switch (r.error.code) {
      case 'room-full':
      case 'room-closed':
      case 'removed':
        return { ok: false, refusal: { reason: r.error.code } };
      case 'colour-taken': {
        const free = PALETTE.filter((c) => join(c).ok);
        // Removed players keep their colours, so every colour can be held with fewer than the
        // limit present. A refusal with no free colour is unreadable on the wire: the room is full.
        return { ok: false, refusal: free.length === 0 ? { reason: 'room-full' } : { reason: 'colour-taken', free } };
      }
      default:
        // cleanName, parseInitials and the palette check at the wire keep name, initials and colour
        // inside the reducer's limits, so nothing else can refuse a join.
        throw new Error(`player/join refused with ${r.error.code}`);
    }
  }

  /** Colours a new player cannot have: removed players keep theirs. */
  taken(): Colour[] {
    const held = new Set<string>(this.state.players.map((p) => p.colour));
    return PALETTE.filter((c) => held.has(c));
  }

  markAllAway(now: number): void {
    for (const p of this.state.players) if (p.status === 'present') this.leave(p.id, now);
  }

  /** The current immutable state, the same reference until something changes. */
  snapshot(): RetroState {
    return this.state;
  }

  /** facilitator/claim as the room. The caller has already checked the facilitator link. */
  claim(player: PlayerId, now: number): Rejection | null {
    return this.apply({ type: 'facilitator/claim', player }, now);
  }

  /** player/presence false. A rejection (closed room, unknown player) changes nothing. */
  leave(player: PlayerId, now: number): void {
    this.apply({ type: 'player/presence', player, present: false }, now);
  }

  submit(player: PlayerId, id: EventId, event: PlayerEvent, now: number): Submission {
    const seen = this.seen.get(player) ?? new RecentIds();
    if (seen.has(id)) return { kind: 'duplicate' };
    const r = reduce(this.state, event, { kind: 'player', id: player }, this.ctx(now));
    if (!r.ok) return { kind: 'rejected', reason: r.error };
    this.state = r.value;
    seen.add(id);
    this.seen.set(player, seen);
    return { kind: 'accepted' };
  }

  /** The raiseHand extra went off: every hand comes down. Returns whether the queue changed. */
  clearHands(now: number): boolean {
    const before = this.state;
    this.apply({ type: 'hands/clear' }, now);
    return this.state !== before;
  }

  tick(now: number): boolean {
    const before = this.state;
    this.apply({ type: 'room/tick' }, now);
    return this.state !== before;
  }

  /** The only way retro state leaves this module. */
  view(player: PlayerId): PlayerView {
    return project(this.state, player);
  }

  /** Who wrote a revealed card. Server only: the clarify nudge is routed with it and never carries it. */
  authorOf(card: CardId): PlayerId | null {
    return this.state.authorship[card] ?? null;
  }

  private apply(event: RetroEvent, now: number): Rejection | null {
    const r = reduce(this.state, event, { kind: 'room' }, this.ctx(now));
    if (!r.ok) return r.error;
    this.state = r.value;
    return null;
  }

  private ctx(now: number): Ctx {
    return { now, ids: this.options.ids, random: this.options.random };
  }
}
