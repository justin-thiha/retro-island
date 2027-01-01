// The board's view of the networked retro. No socket import: src/net/room.ts
// owns the socket and feeds this the retro messages. No optimistic state: the
// view changes only when the server sends one.

import type { PlayerView } from '../retro/project';
import type { CardId, PlayerEvent, PlayerId } from '../retro/types';
import type { Vec3 } from '../world/vec3';
import type { Throw } from '../toys/arc';
import type { Extras } from '../toys/extras';
import type { ToyRef } from '../toys/model';
import type { Reaction } from '../toys/reactions';
import { ToyStore } from './toys';
import { newEventId, type ClientMessage, type EventId, type ServerMessage, type WireReason } from './protocol';

/** What a dispatch can resolve with. `offline` and `too-large` are local and never cross the wire. */
export type RoomError = WireReason | { readonly code: 'offline' } | { readonly code: 'too-large' };

/** Where the board reads and writes retro state. A Room exists only once its first view has arrived. */
export interface Room {
  view(): PlayerView;
  /** Resolves null on ack, the reason on reject, or offline if the socket closes first. */
  dispatch(event: PlayerEvent): Promise<RoomError | null>;
  /** Teleports everyone to the current stop. Facilitator only; settles like dispatch. */
  gather(): Promise<RoomError | null>;
  subscribe(listener: () => void): () => void;
  /** The server asked this player, as a card's author, to say more about it. */
  onNudge(listener: (card: CardId | null) => void): () => void;
  readonly toys: ToyStore;
  /** Toy requests settle like dispatch. None changes `toys` until the server's next toys frame. */
  grab(toy: ToyRef): Promise<RoomError | null>;
  dropToy(): Promise<RoomError | null>;
  throwToy(t: Throw): Promise<RoomError | null>;
  /** Facilitator only: switch some of the room's extras, from setup or the command bar's Extras. */
  setExtras(patch: Partial<Extras>): Promise<RoomError | null>;
  /** T41: lift a player (and their stack) onto your head. */
  grabPlayer(target: PlayerId): Promise<RoomError | null>;
  /** Throw or set down the top of your stack, named so a stale request cannot hit someone else. */
  throwPlayer(target: PlayerId, v: Vec3): Promise<RoomError | null>;
  setDownPlayer(target: PlayerId): Promise<RoomError | null>;
  struggle(): Promise<RoomError | null>;
  climb(onto: PlayerId): Promise<RoomError | null>;
  /** T68: a quick reaction, over your own head or into the board's count. */
  react(reaction: Reaction, on: 'head' | 'board'): Promise<RoomError | null>;
}

export type SendResult = 'sent' | 'offline' | 'too-large';
/** The client messages that expect an ack or a reject under their id. */
export type Request = Extract<
  ClientMessage,
  {
    type: 'event' | 'gather' | 'grab' | 'drop' | 'throw' | 'extras' | 'grabPlayer' | 'throwPlayer' | 'release' | 'struggle' | 'climb' | 'react';
  }
>;
export type RetroInbound = Extract<ServerMessage, { type: 'view' | 'ack' | 'reject' | 'nudge' }>;

export class RemoteRoom implements Room {
  private current: PlayerView;
  private readonly pending = new Map<EventId, (r: RoomError | null) => void>();
  private readonly listeners = new Set<() => void>();
  private readonly nudgeListeners = new Set<(card: CardId | null) => void>();

  constructor(
    private readonly send: (request: Request) => SendResult,
    first: PlayerView,
    readonly toys: ToyStore = new ToyStore(),
  ) {
    this.current = first;
  }

  view(): PlayerView {
    return this.current;
  }

  dispatch(event: PlayerEvent): Promise<RoomError | null> {
    return this.request((id) => ({ type: 'event', id, event }));
  }

  gather(): Promise<RoomError | null> {
    return this.request((id) => ({ type: 'gather', id }));
  }

  grab(toy: ToyRef): Promise<RoomError | null> {
    return this.request((id) => ({ type: 'grab', id, toy }));
  }

  dropToy(): Promise<RoomError | null> {
    return this.request((id) => ({ type: 'drop', id }));
  }

  throwToy(t: Throw): Promise<RoomError | null> {
    return this.request((id) => ({ type: 'throw', id, from: t.from, v: t.v }));
  }

  setExtras(patch: Partial<Extras>): Promise<RoomError | null> {
    return this.request((id) => ({ type: 'extras', id, extras: patch }));
  }

  grabPlayer(target: PlayerId): Promise<RoomError | null> {
    return this.request((id) => ({ type: 'grabPlayer', id, target }));
  }

  throwPlayer(target: PlayerId, v: Vec3): Promise<RoomError | null> {
    return this.request((id) => ({ type: 'throwPlayer', id, target, v }));
  }

  setDownPlayer(target: PlayerId): Promise<RoomError | null> {
    return this.request((id) => ({ type: 'release', id, target }));
  }

  struggle(): Promise<RoomError | null> {
    return this.request((id) => ({ type: 'struggle', id }));
  }

  climb(onto: PlayerId): Promise<RoomError | null> {
    return this.request((id) => ({ type: 'climb', id, onto }));
  }

  react(reaction: Reaction, on: 'head' | 'board'): Promise<RoomError | null> {
    return this.request((id) => ({ type: 'react', id, reaction, on }));
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onNudge(listener: (card: CardId | null) => void): () => void {
    this.nudgeListeners.add(listener);
    return () => this.nudgeListeners.delete(listener);
  }

  receive(msg: RetroInbound): void {
    switch (msg.type) {
      case 'view':
        this.current = msg.view;
        for (const l of this.listeners) l();
        return;
      case 'ack':
        this.settle(msg.id, null);
        return;
      case 'reject':
        this.settle(msg.id, msg.reason);
        return;
      case 'nudge':
        for (const l of this.nudgeListeners) l(msg.cardId);
        return;
    }
  }

  /** The socket closed. The next socket joins as a new player, so nothing pending can still be answered. */
  drop(): void {
    const waiting = [...this.pending.values()];
    this.pending.clear();
    for (const resolve of waiting) resolve({ code: 'offline' });
  }

  private request(build: (id: EventId) => Request): Promise<RoomError | null> {
    const id = newEventId();
    return new Promise((resolve) => {
      const sent = this.send(build(id));
      if (sent === 'sent') this.pending.set(id, resolve);
      else resolve({ code: sent });
    });
  }

  private settle(id: EventId, result: RoomError | null): void {
    const resolve = this.pending.get(id);
    if (!resolve) return;
    this.pending.delete(id);
    resolve(result);
  }
}
