// T78's console transport: a relay through the island tab. The island posts the facilitator's
// own PlayerView on a BroadcastChannel named for the room; the console posts the facilitator's
// requests back and the island sends them through its own Room. No server change, and the
// console never joins, so it can never be a player (no roster entry, no next-facilitator spin).
//
// Liveness is two Web Locks, one held by each side for its lifetime. Each side queues on the
// other's lock, which the browser grants the moment that tab goes, goodbye or not. A heartbeat
// timer would not do: a tab hidden for five minutes runs its timers once a minute.

import { withLaterFields, type RoomId } from '../net/protocol';
import type { RoomError } from '../net/retroRoom';
import type { ToyState } from '../net/toys';
import type { PlayerView } from '../retro/project';
import type { CardId, PlayerEvent } from '../retro/types';
import { type Extras, parseExtras, sameExtras } from '../toys/extras';

/** Scoped to the room: a BroadcastChannel reaches every tab of the origin, other rooms included. */
export const channelName = (room: RoomId) => `retro-island-console:${room}`;
const lockName = (room: RoomId, side: 'island' | 'console') => `retro-island-console:${room}:${side}`;
/**
 * The console tab's window name, so the island's Open console and Go to console reach one tab.
 * A window name outlives navigation to other sites in that tab, so it holds a one-way hash
 * (FNV-1a) of the room id, never the id itself, which is the player link.
 */
export function consoleWindowName(room: RoomId): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < room.length; i++) h = Math.imul(h ^ room.charCodeAt(i), 0x01000193) >>> 0;
  return `retro-console-${h.toString(16).padStart(8, '0')}`;
}

/** What the console asks the island to do on the facilitator's behalf. */
export type ConsoleRequest =
  | { readonly type: 'event'; readonly event: PlayerEvent }
  | { readonly type: 'gather' }
  | { readonly type: 'extras'; readonly extras: Partial<Extras> }
  /** Edit setup: the setup screen lives in the island tab. */
  | { readonly type: 'setup' };

type Island =
  /** The facilitator's own view, exactly as the room projected it (D5), and the room's extras. */
  | { readonly kind: 'view'; readonly view: PlayerView; readonly extras: Extras | null }
  | { readonly kind: 'result'; readonly id: string; readonly error: RoomError | null }
  /** The island stopped hosting: it closed, or this player is no longer the facilitator. */
  | { readonly kind: 'bye' };
type Console = { readonly kind: 'hello' } | { readonly kind: 'bye' } | { readonly kind: 'request'; readonly id: string; readonly request: ConsoleRequest };

export type IslandMessage = Island & { readonly from: 'island'; readonly room: RoomId };
/** `console` names the console tab, so the island hears only the console it opened for, and a second one cannot close it. */
export type ConsoleMessage = Console & { readonly from: 'console'; readonly room: RoomId; readonly console: string };

const ISLAND_KINDS: readonly string[] = ['view', 'result', 'bye'] satisfies Island['kind'][];
const CONSOLE_KINDS: readonly string[] = ['hello', 'bye', 'request'] satisfies Console['kind'][];

/** Same origin is the only sender, but a message for another room, or from the other side, is dropped. */
function read<M>(data: unknown, from: 'island' | 'console', room: RoomId, kinds: readonly string[]): M | null {
  if (typeof data !== 'object' || data === null) return null;
  const m = data as { from?: unknown; room?: unknown; kind?: unknown };
  return m.from === from && m.room === room && typeof m.kind === 'string' && kinds.includes(m.kind) ? (data as M) : null;
}

/** The two lock moves each side needs. Injected, so the relay runs under test without a browser. */
export interface Locks {
  /** Holds `name` until `signal` aborts. Resolves once held; calls `onQueued` first if someone else holds it. */
  hold(name: string, signal: AbortSignal, onQueued?: () => void): Promise<void>;
  /** Resolves once `name` is free, that is once its holder has gone. */
  released(name: string, signal: AbortSignal): Promise<void>;
}

/** The browser's Web Locks, or null where there are none (an insecure origin), and then no console is offered. */
export function webLocks(): Locks | null {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (!locks || typeof BroadcastChannel === 'undefined') return null;
  return {
    hold: (name, signal, onQueued) =>
      new Promise((held) => {
        const keep = () => {
          // Granted after an abort that came too late to cancel the request (StrictMode's
          // mount, unmount, mount): give it straight back, or it stays held for the tab's life.
          if (signal.aborted) return;
          held();
          return new Promise<void>((release) => signal.addEventListener('abort', () => release(), { once: true }));
        };
        locks
          .request(name, { ifAvailable: true }, (lock) => {
            if (lock !== null) return keep();
            onQueued?.();
            locks.request(name, { signal }, keep).catch(() => {});
            return undefined;
          })
          .catch(() => {});
      }),
    released: (name, signal) =>
      new Promise((free) => {
        locks.request(name, { signal }, () => void (signal.aborted || free())).catch(() => {});
      }),
  };
}

/** What the island lends the relay: its view and its own Room. */
export interface IslandSide {
  view(): PlayerView;
  extras(): Extras | null;
  perform(request: ConsoleRequest): Promise<RoomError | null>;
}

export interface ConsoleHost {
  /** Posts the current view, if a console is listening. */
  publish(): void;
  /** Says goodbye and stops. Idempotent. */
  close(): void;
}

/** The island's half. `onOpen` follows the console's real state: hello opens it; a goodbye or its lock coming free closes it. */
export function hostConsole(room: RoomId, side: IslandSide, locks: Locks, onOpen: (open: boolean) => void): ConsoleHost {
  const stop = new AbortController();
  const channel = new BroadcastChannel(channelName(room));
  // The console tab this island serves: the last to say hello, until its goodbye or its lock coming free.
  let current: string | null = null;
  // Each hello starts a generation, so a stale lock release cannot close a console that said hello since.
  let generation = 0;
  const setCurrent = (next: string | null) => {
    const was = current !== null;
    current = next;
    if (was !== (next !== null)) onOpen(next !== null);
  };
  const post = (m: Island) => channel.postMessage({ ...m, from: 'island', room } satisfies IslandMessage);
  const publish = () => post({ kind: 'view', view: side.view(), extras: side.extras() });

  void locks.hold(lockName(room, 'island'), stop.signal).then(() => {
    if (stop.signal.aborted) return;
    channel.onmessage = (e: MessageEvent) => {
      const m = read<ConsoleMessage>(e.data, 'console', room, CONSOLE_KINDS);
      if (m === null) return;
      switch (m.kind) {
        case 'hello': {
          const mine = ++generation;
          setCurrent(m.console);
          publish();
          void locks.released(lockName(room, 'console'), stop.signal).then(() => {
            if (generation === mine) setCurrent(null);
          });
          return;
        }
        case 'bye':
          // Only the console this island serves can close it; a second console waiting its turn cannot.
          if (m.console !== current) return;
          generation++;
          setCurrent(null);
          return;
        case 'request':
          // A console this island does not serve gets an answer, so it never waits on silence.
          if (m.console !== current) {
            post({ kind: 'result', id: m.id, error: { code: 'offline' } });
            return;
          }
          void side.perform(m.request).then((error) => {
            if (!stop.signal.aborted) post({ kind: 'result', id: m.id, error });
          });
          return;
      }
    };
    // A console that outlived this tab's last load hears this and says hello again.
    publish();
  });

  return {
    publish: () => {
      if (current !== null && !stop.signal.aborted) publish();
    },
    close: () => {
      if (stop.signal.aborted) return;
      post({ kind: 'bye' });
      stop.abort();
      channel.close();
      setCurrent(null);
    },
  };
}

/** blocked: another console of this room is open in this browser, and this one waits its turn. */
export type RelayStatus = 'blocked' | 'waiting' | 'live';

/**
 * The console's half: a RetroSource fed by the island tab. Its view is the facilitator's own,
 * as the room projected it, so the console holds nothing the facilitator's view does not (D5).
 */
export class RelayRoom {
  private current: PlayerView | null = null;
  private toyState: ToyState = { extras: null, carried: [], riders: new Map(), reactions: null };
  private alive = false;
  private holding = false;
  private queued = false;
  private generation = 0;
  private readonly id = crypto.randomUUID();
  private readonly pending = new Map<string, (r: RoomError | null) => void>();
  private readonly listeners = new Set<() => void>();
  private readonly toyListeners = new Set<() => void>();
  private readonly stop = new AbortController();
  private readonly channel: BroadcastChannel;

  constructor(
    private readonly room: RoomId,
    private readonly locks: Locks,
  ) {
    this.channel = new BroadcastChannel(channelName(room));
    const queued = () => {
      this.queued = true;
      this.notify();
    };
    void locks.hold(lockName(room, 'console'), this.stop.signal, queued).then(() => {
      if (this.stop.signal.aborted) return;
      this.holding = true;
      this.channel.onmessage = (e: MessageEvent) => this.receive(e.data);
      this.hello();
      this.notify();
    });
  }

  /** Blocked behind another console, waiting until the island tab answers as the facilitator, live while it does. */
  status(): RelayStatus {
    if (!this.holding) return this.queued ? 'blocked' : 'waiting';
    return this.alive && this.current !== null ? 'live' : 'waiting';
  }

  /** Only while live. */
  view(): PlayerView {
    if (this.current === null) throw new Error('the relay has no view yet');
    return this.current;
  }

  readonly toys = {
    get: (): ToyState => this.toyState,
    subscribe: (listener: () => void): (() => void) => {
      this.toyListeners.add(listener);
      return () => this.toyListeners.delete(listener);
    },
  };

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Nudges go to a card's author on their own socket; the console has none. */
  onNudge(_listener: (card: CardId | null) => void): () => void {
    return () => {};
  }

  dispatch(event: PlayerEvent): Promise<RoomError | null> {
    return this.request({ type: 'event', event });
  }

  gather(): Promise<RoomError | null> {
    return this.request({ type: 'gather' });
  }

  setExtras(patch: Partial<Extras>): Promise<RoomError | null> {
    return this.request({ type: 'extras', extras: patch });
  }

  /** The console shows no reactions, so it never sends one. */
  react(): Promise<RoomError | null> {
    return Promise.resolve({ code: 'offline' });
  }

  openSetup(): Promise<RoomError | null> {
    return this.request({ type: 'setup' });
  }

  /** Says goodbye, so the island's bar expands at once. Idempotent. A console still waiting its turn has nothing to close. */
  close(): void {
    if (this.stop.signal.aborted) return;
    if (this.holding) this.post({ kind: 'bye' });
    this.stop.abort();
    this.channel.close();
    this.gone();
  }

  private post(m: Console): void {
    this.channel.postMessage({ ...m, from: 'console', room: this.room, console: this.id } satisfies ConsoleMessage);
  }

  private hello(): void {
    this.post({ kind: 'hello' });
  }

  private receive(data: unknown): void {
    const m = read<IslandMessage>(data, 'island', this.room, ISLAND_KINDS);
    if (m === null) return;
    switch (m.kind) {
      case 'view': {
        if (!this.alive) {
          // Every island that starts hosting is greeted, even one that missed the first hello
          // (it loaded after this console, or reloaded): its bar collapses and it serves this console.
          this.hello();
          this.alive = true;
          const mine = ++this.generation;
          void this.locks.released(lockName(this.room, 'island'), this.stop.signal).then(() => {
            if (this.generation === mine) this.gone();
          });
        }
        // An island tab still on a build from before T85 or T84, on a room server from before it, leaves their fields out.
        this.current = withLaterFields(m.view);
        // An island tab still on a build from before T67 sends no extras: read as unsupported, not as a crash.
        const extras = parseExtras(m.extras);
        if (!sameExtras(extras, this.toyState.extras)) {
          this.toyState = { ...this.toyState, extras };
          for (const l of this.toyListeners) l();
        }
        this.notify();
        return;
      }
      case 'result': {
        const resolve = this.pending.get(m.id);
        if (!resolve) return;
        this.pending.delete(m.id);
        resolve(m.error);
        return;
      }
      case 'bye':
        this.gone();
        return;
    }
  }

  /** The island went: nothing pending can be answered, and a new island must be greeted again. */
  private gone(): void {
    this.generation++;
    const waiting = [...this.pending.values()];
    this.pending.clear();
    for (const resolve of waiting) resolve({ code: 'offline' });
    if (!this.alive) return;
    this.alive = false;
    this.notify();
  }

  private notify(): void {
    for (const l of this.listeners) l();
  }

  private request(request: ConsoleRequest): Promise<RoomError | null> {
    if (!this.alive) return Promise.resolve({ code: 'offline' });
    const id = crypto.randomUUID();
    return new Promise((resolve) => {
      this.pending.set(id, resolve);
      this.post({ kind: 'request', id, request });
    });
  }
}
