// The Node twin of server/index.ts: RoomCore behind the same URLs, over `ws`.
// It holds no room policy. What it adds is what a Durable Object gives the
// Worker for free: one ordered output per room that sends nothing before its
// record is durable, an alarm that outlives a restart, and dead-socket detection.

import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { encode, EVENT_FRAME_MAX, isRoomId, type RoomCheck, type RoomId } from '../../src/net/protocol';
import { RoomCore, TICK_MS, type ConnId, type Step } from '../core';
import { serveClient, type Client } from './client';
import type { Store } from './store';

/** PARTY in src/net/room.ts, which imports React and the browser socket. */
const ROOM_PATH = /^\/parties\/retro-room\/([^/]+)\/?$/;
/** Four bytes a character: a frame the parser would accept is never cut off here. */
const PAYLOAD_MAX = EVENT_FRAME_MAX * 4;
const CLIENT_PATH = '/client/';
const PING_MS = 30_000;
const RETRY_MS = 60_000;
/** setTimeout fires at once above this; an early alarm only re-arms itself. */
const TIMEOUT_MAX = 2 ** 31 - 1;

export interface HostOptions {
  readonly store: Store;
  readonly ttlMs: number;
  /** Exact origins, or `*` for any. A request without an Origin is not from a browser page and is let through. */
  readonly origins: readonly string[];
  readonly port: number;
  readonly hostname?: string;
  /** The embed build, served at /client/. Left out, the host serves rooms only. */
  readonly client?: Client;
  readonly log?: (message: string, error: unknown) => void;
}

export interface RoomHost {
  readonly port: number;
  close(): Promise<void>;
}

class NodeRoom {
  readonly ready: Promise<void>;
  /** Sockets and requests using this room. It leaves the map only at zero. */
  users = 0;
  private readonly core: RoomCore;
  private readonly sockets = new Map<ConnId, WebSocket>();
  private output: Promise<void> = Promise.resolve();
  private stored = false;
  private dead = false;
  private tick: NodeJS.Timeout | null = null;
  private alarm: NodeJS.Timeout | null = null;

  constructor(
    readonly id: RoomId,
    private readonly store: Store,
    ttlMs: number,
    private readonly onFail: (room: NodeRoom, error: unknown) => void,
    private readonly onExpired: (room: NodeRoom) => void,
  ) {
    this.core = new RoomCore({ roomId: id, ttlMs });
    this.ready = store.load(id).then((record) => this.run(this.core.load(record, Date.now())));
  }

  get failed(): boolean {
    return this.dead;
  }

  get occupied(): boolean {
    return this.core.occupied;
  }

  /** Nothing would be lost by forgetting this room. */
  get idle(): boolean {
    return this.users === 0 && !this.stored;
  }

  connect(ws: WebSocket): void {
    const conn = randomUUID();
    this.sockets.set(conn, ws);
    ws.on('message', (data, isBinary) => this.act(() => this.core.receive(conn, isBinary ? data : data.toString(), Date.now())));
    ws.on('close', () => {
      this.sockets.delete(conn);
      this.act(() => this.core.disconnect(conn, Date.now()));
    });
  }

  check(): RoomCheck {
    return this.core.check();
  }

  async create(body: string): Promise<number> {
    const { status, step } = this.core.create(body, Date.now());
    await this.run(step);
    if (this.failed) throw new Error('the room could not be saved');
    return status;
  }

  /** Resolves once nothing is left to store or send, steps added while waiting included: a room dropped earlier loses its wipe. */
  async drained(): Promise<void> {
    for (let seen: Promise<void> | null = null; seen !== this.output; ) {
      seen = this.output;
      await seen;
    }
  }

  stop(): void {
    this.dead = true;
    if (this.tick) clearInterval(this.tick);
    if (this.alarm) clearTimeout(this.alarm);
    this.tick = this.alarm = null;
    for (const ws of this.sockets.values()) ws.terminate();
  }

  private act(step: () => Step): void {
    if (!this.dead) void this.run(step());
  }

  /** The room's only way out. Steps leave in the order the core made them, each stored before it is sent. */
  private run(step: Step): Promise<void> {
    const { persist } = step;
    if (persist.kind !== 'none') {
      if (this.alarm) clearTimeout(this.alarm);
      this.alarm = null;
      this.stored = persist.kind === 'save';
    }
    if (persist.kind === 'save') {
      const delay = Math.min(Math.max(persist.alarmAt - Date.now(), 0), TIMEOUT_MAX);
      this.alarm = setTimeout(() => {
        this.act(() => this.core.expire(Date.now()));
        void this.drained().then(() => this.onExpired(this));
      }, delay);
    }
    if (this.core.occupied && !this.tick) {
      this.tick = setInterval(() => this.act(() => ({ persist: { kind: 'none' }, out: this.core.tick(Date.now()) })), TICK_MS);
    } else if (!this.core.occupied && this.tick) {
      clearInterval(this.tick);
      this.tick = null;
    }
    this.output = this.output.then(() => this.apply(step)).catch((e: unknown) => {
      if (!this.dead) this.onFail(this, e);
    });
    return this.output;
  }

  private async apply({ persist, out }: Step): Promise<void> {
    if (this.dead) return;
    if (persist.kind === 'save') await this.store.save(this.id, persist.record);
    else if (persist.kind === 'wipe') await this.store.wipe(this.id);
    for (const { to, msg, close } of out) {
      const frame = encode(msg);
      for (const conn of to) {
        const ws = this.sockets.get(conn);
        if (ws?.readyState !== ws?.OPEN) continue;
        ws?.send(frame);
        if (close) ws?.close(1000, msg.type);
      }
    }
  }
}

export async function startHost({ store, ttlMs, origins, port, hostname, client, log = console.error }: HostOptions): Promise<RoomHost> {
  const rooms = new Map<RoomId, NodeRoom>();
  const retries = new Set<NodeJS.Timeout>();
  let closing = false;

  // What a Durable Object does when a write fails: drop what was never stored, sockets included, and
  // start again from the last record when the clients reconnect.
  const fail = (room: NodeRoom, error: unknown) => {
    log(`room ${room.id.slice(0, 6)}: storage failed, dropping it to its last saved state`, error);
    room.stop();
    if (rooms.get(room.id) === room) rooms.delete(room.id);
    if (closing) return;
    // The record may still hold cards, so its wipe must not wait for a visitor.
    const retry = setTimeout(() => {
      retries.delete(retry);
      void use(room.id, async () => {}).catch(() => {});
    }, RETRY_MS);
    retries.add(retry);
  };

  const forget = (room: NodeRoom) => {
    if (!room.idle || rooms.get(room.id) !== room) return;
    rooms.delete(room.id);
    room.stop();
  };

  const acquire = (id: RoomId): NodeRoom => {
    let room = rooms.get(id);
    if (!room) {
      room = new NodeRoom(id, store, ttlMs, fail, forget);
      rooms.set(id, room);
    }
    room.users += 1;
    return room;
  };
  const release = async (room: NodeRoom) => {
    room.users -= 1;
    // A wipe still on its way out must finish before the same id may load again.
    await room.drained();
    forget(room);
  };
  const use = async <T>(id: RoomId, work: (room: NodeRoom) => Promise<T>): Promise<T> => {
    const room = acquire(id);
    try {
      await room.ready.catch((e: unknown) => {
        if (rooms.get(id) === room) fail(room, e);
        throw e;
      });
      if (room.failed) throw new Error('the room could not be saved');
      return await work(room);
    } finally {
      await release(room);
    }
  };

  const allowed = (origin: string | undefined) => origin === undefined || origins.includes('*') || origins.includes(origin);
  // Not new URL(): it throws on a target like `//`, and here that would be anyone's way to stop the process.
  const pathOf = (req: IncomingMessage) => (req.url ?? '').split('?', 1)[0] ?? '';
  const roomOf = (req: IncomingMessage): RoomId | null => {
    const id = ROOM_PATH.exec(pathOf(req))?.[1];
    return id !== undefined && isRoomId(id) ? id : null;
  };

  const answer = async (req: IncomingMessage, res: ServerResponse): Promise<number> => {
    const { origin } = req.headers;
    if (req.method === 'GET' && pathOf(req) === '/health') {
      const occupiedRooms = [...rooms.values()].filter((r) => r.occupied).length;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: true, occupiedRooms }));
      return 200;
    }
    const path = pathOf(req);
    const file = client && path.startsWith(CLIENT_PATH) ? path.slice(CLIENT_PATH.length) : null;
    const id = roomOf(req);
    if (file === null && id === null) return 404;
    if (!allowed(origin)) return 403;
    res.setHeader('Vary', 'Origin');
    if (origin !== undefined) res.setHeader('Access-Control-Allow-Origin', origin);
    if (client && file !== null) return req.method === 'GET' || req.method === 'HEAD' ? serveClient(client, file, req, res) : 404;
    if (id === null) return 404;
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      return 204;
    }
    if (req.method === 'GET') {
      if (closing) return 503;
      return use(id, async (room) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify(room.check()));
        return 200;
      });
    }
    if (req.method !== 'POST') return 404;
    const body = await readBody(req);
    if (body === null) return 413;
    // Checked after the body: a slow request must not open a room the shutdown has already passed.
    if (closing) return 503;
    return use(id, (room) => room.create(body));
  };

  const http = createServer((req, res) => {
    answer(req, res).then(
      (status) => {
        if (!res.writableEnded) res.writeHead(status).end();
      },
      (e: unknown) => {
        log('request failed', e);
        if (!res.headersSent) res.writeHead(500);
        res.end();
      },
    );
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: PAYLOAD_MAX });
  const alive = new WeakSet<WebSocket>();
  http.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    socket.on('error', () => socket.destroy());
    const refuse = (status: string) => socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    const id = roomOf(req);
    if (id === null) return refuse('404 Not Found');
    if (!allowed(req.headers.origin)) return refuse('403 Forbidden');
    if (closing) return refuse('503 Service Unavailable');
    // The room is loaded before the handshake: a frame sent straight after `open` always finds its listener.
    use(id, (room) =>
      new Promise<void>((done) => {
        socket.once('close', () => done());
        if (socket.destroyed) return done();
        wss.handleUpgrade(req, socket, head, (ws) => {
          ws.on('error', () => ws.terminate());
          ws.on('pong', () => alive.add(ws));
          alive.add(ws);
          room.connect(ws);
        });
      }),
    ).catch(() => refuse('500 Internal Server Error'));
  });

  // Before the port opens, so /health never answers while expired rooms are still on disk.
  // Loading a stored room wipes it if it expired while the host was down, and re-arms its alarm if not.
  for (const id of await store.list()) await use(id, async () => {}).catch(() => {});
  await new Promise<void>((resolve, reject) => {
    http.once('error', reject);
    http.listen(port, hostname, () => resolve());
  });

  // A laptop that slept leaves a socket that never closes, and a proxy drops one that says nothing.
  const ping = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.delete(ws)) ws.terminate();
      else ws.ping();
    }
  }, PING_MS);

  return {
    port: (http.address() as AddressInfo).port,
    async close() {
      closing = true;
      clearInterval(ping);
      for (const retry of retries) clearTimeout(retry);
      const stopped = new Promise<void>((resolve) => http.close(() => resolve()));
      // No new frames, so what is being stored now is all there is to wait for.
      for (const ws of wss.clients) ws.pause();
      const open = [...rooms.values()];
      await Promise.all(open.map((room) => room.drained()));
      for (const room of open) room.stop();
      http.closeAllConnections();
      await stopped;
    },
  };
}

/** The body as text, or null past the largest frame the protocol has. */
async function readBody(req: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > PAYLOAD_MAX) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}
