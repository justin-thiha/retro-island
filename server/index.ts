import { Server, routePartykitRequest, type Connection, type WSMessage } from 'partyserver';
import { encode, isRoomId, type RoomId } from '../src/net/protocol';
// The entry may export only handlers and classes, so roomTtl lives in core.ts.
import { roomTtl, RoomCore, TICK_MS, type Step } from './core';
import { RECORD_KEY } from './record';

export interface Env {
  RetroRoom: DurableObjectNamespace<RetroRoom>;
  /** Milliseconds from creation to the wipe. */
  ROOM_TTL_MS?: string;
}

export class RetroRoom extends Server<Env> {
  // Positions keep the room busy, and wrangler dev and production differ in hibernation behaviour.
  static override options = { hibernate: false };

  // Built in onStart: partyserver's `name` throws before initialisation, and every handler runs after onStart.
  private core!: RoomCore;
  private timer: ReturnType<typeof setInterval> | null = null;

  override async onStart(): Promise<void> {
    this.core = new RoomCore({ roomId: this.name as RoomId, ttlMs: roomTtl(this.env.ROOM_TTL_MS) });
    const stored = await this.ctx.storage.get<string>(RECORD_KEY);
    this.run(this.core.load(stored ?? null, Date.now()));
  }

  override onMessage(conn: Connection, message: WSMessage): void {
    this.run(this.core.receive(conn.id, message, Date.now()));
  }

  override onClose(conn: Connection): void {
    this.run(this.core.disconnect(conn.id, Date.now()));
  }

  override onError(conn: Connection): void {
    this.run(this.core.disconnect(conn.id, Date.now()));
  }

  override async onRequest(req: Request): Promise<Response> {
    if (req.method === 'GET') return Response.json(this.core.check(), { headers: { 'Cache-Control': 'no-store' } });
    const { status, step } = this.core.create(await req.text(), Date.now());
    this.run(step);
    return new Response(null, { status });
  }

  override onAlarm(): void {
    this.run(this.core.expire(Date.now()));
  }

  /**
   * The only place storage is written. Storage calls are issued, never awaited,
   * before any send: the output gate holds every frame and HTTP response until
   * they are durable, and drops them if a write fails.
   */
  private run({ persist, out }: Step): void {
    const storage = this.ctx.storage;
    if (persist.kind === 'save') {
      void storage.put(RECORD_KEY, persist.record);
      void storage.setAlarm(persist.alarmAt);
    } else if (persist.kind === 'wipe') {
      void storage.deleteAlarm();
      void storage.deleteAll();
    }
    for (const { to, msg, close } of out) {
      const frame = encode(msg);
      for (const id of to) {
        try {
          const conn = this.getConnection(id);
          conn?.send(frame);
          if (close) conn?.close(1000, msg.type);
        } catch {
          // The socket closed between the event and the send; its onClose cleans up.
        }
      }
    }
    // An empty room stops ticking so the object can be evicted.
    if (this.core.occupied && !this.timer) {
      this.timer = setInterval(() => this.run({ persist: { kind: 'none' }, out: this.core.tick(Date.now()) }), TICK_MS);
    } else if (!this.core.occupied && this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

const notFound = () => new Response('Not found', { status: 404 });

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    // Both hooks run before the Durable Object is fetched, so a malformed room never instantiates one.
    const response = await routePartykitRequest(req, env, {
      cors: true,
      onBeforeConnect: (_req, lobby) => (isRoomId(lobby.name) ? undefined : notFound()),
      onBeforeRequest: (r, lobby) => ((r.method === 'POST' || r.method === 'GET') && isRoomId(lobby.name) ? undefined : notFound()),
    });
    return response ?? notFound();
  },
} satisfies ExportedHandler<Env>;
