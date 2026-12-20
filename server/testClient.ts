// A player as the room server sees one: a plain WebSocket and the frames it received.
import { randomUUID } from 'node:crypto';
import { WebSocket } from 'ws';
import { encode, encodeCreateRequest, encodeEvent, newEventId, newFacToken, parseServerMessage, type FacToken, type RoomId, type ServerMessage } from '../src/net/protocol';
import type { PlayerEvent } from '../src/retro/types';
import type { PlayerView } from '../src/retro/project';
import { roomIdOfSync } from './core';
import { joinFrame } from './roomkit';

type Of<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>;

export const roomUrl = (base: string, room: string) => `${base}/parties/retro-room/${room}`;

export const postCreate = (base: string, facToken: FacToken, room: string = roomIdOfSync(facToken), init: RequestInit = {}) =>
  fetch(`http://${roomUrl(base, room)}`, { method: 'POST', body: encodeCreateRequest(facToken), ...init });

export async function openRoomOn(base: string): Promise<{ room: RoomId; facToken: FacToken }> {
  const facToken = newFacToken();
  const { status } = await postCreate(base, facToken);
  if (status !== 201) throw new Error(`create answered ${status}`);
  return { room: roomIdOfSync(facToken), facToken };
}

export class TestClient {
  readonly received: ServerMessage[] = [];
  closed = false;
  private readonly waiters = new Set<() => void>();

  private constructor(private readonly ws: WebSocket) {
    ws.on('message', (data) => {
      const msg = parseServerMessage(data.toString());
      if (msg) this.received.push(msg);
      this.wake();
    });
    ws.on('close', () => {
      this.closed = true;
      this.wake();
    });
  }

  static async open(base: string, room: string, headers: Record<string, string> = {}): Promise<TestClient> {
    // The Worker takes the client's _pk as the connection's identity, so each needs its own, as partysocket sends.
    const ws = new WebSocket(`ws://${roomUrl(base, room)}?_pk=${randomUUID()}`, { headers });
    const client = new TestClient(ws);
    await new Promise<void>((resolve, reject) => ws.once('open', resolve).once('error', reject));
    return client;
  }

  static async join(base: string, room: string, who: string, colour: number): Promise<TestClient> {
    const client = await TestClient.open(base, room);
    client.send(joinFrame(who, who, colour));
    await client.next('welcome');
    return client;
  }

  send(frame: string | Buffer): void {
    this.ws.send(frame);
  }

  /** Sends an event and resolves with the server's ack or reject. */
  async event(event: PlayerEvent): Promise<Of<'ack'> | Of<'reject'>> {
    const id = newEventId();
    this.send(encodeEvent(id, event)!);
    return this.until('an answer', () => this.received.find((m): m is Of<'ack'> | Of<'reject'> => (m.type === 'ack' || m.type === 'reject') && m.id === id));
  }

  async claim(facToken: FacToken): Promise<void> {
    const id = newEventId();
    this.send(encode({ type: 'claim', id, facToken }));
    await this.until('the claim to be accepted', () => this.received.find((m) => m.type === 'ack' && m.id === id));
  }

  next<T extends ServerMessage['type']>(type: T): Promise<Of<T>> {
    return this.until(type, () => this.received.find((m): m is Of<T> => m.type === type));
  }

  view(what: string, test: (view: PlayerView) => boolean): Promise<PlayerView> {
    return this.until(what, () => {
      const last = this.received.filter((m): m is Of<'view'> => m.type === 'view').at(-1);
      return last && test(last.view) ? last.view : undefined;
    });
  }

  untilClosed(): Promise<true> {
    return this.until('the socket to close', () => (this.closed ? true : undefined));
  }

  close(): void {
    this.ws.close();
  }

  private wake(): void {
    for (const w of [...this.waiters]) w();
  }

  private until<T>(what: string, find: () => T | undefined, ms = 10_000): Promise<T> {
    return new Promise((resolve, reject) => {
      const check = () => {
        const hit = find();
        if (hit === undefined) return;
        clearTimeout(timer);
        this.waiters.delete(check);
        resolve(hit);
      };
      const timer = setTimeout(() => {
        this.waiters.delete(check);
        reject(new Error(`waited ${ms} ms for ${what}; received ${this.received.map((m) => m.type).join(', ') || 'nothing'}`));
      }, ms);
      this.waiters.add(check);
      check();
    });
  }
}
