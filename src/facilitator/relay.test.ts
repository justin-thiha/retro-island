import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RoomId } from '../net/protocol';
import { project, type PlayerView } from '../retro/project';
import { F, room as retroRoom, testCtx } from '../retro/testkit';
import type { PlayerEvent } from '../retro/types';
import { channelName, consoleWindowName, hostConsole, RelayRoom, type ConsoleRequest, type IslandMessage, type IslandSide, type Locks } from './relay';
import { DEFAULT_EXTRAS } from '../toys/extras';

const ROOM = 'room-one' as RoomId;
const OTHER = 'room-two' as RoomId;
const VIEW = project(retroRoom(testCtx()), F);

/** One browser's lock manager. Each tab gets its own Locks; crash() drops a tab's locks with no goodbye. */
function browserLocks() {
  type Waiter = { tab: number; grant: () => void };
  const holder = new Map<string, number | null>();
  const queue = new Map<string, Waiter[]>();
  const next = (name: string) => {
    // Grants until someone holds it; a released() waiter takes it and gives it straight back.
    while (holder.get(name) == null) {
      const w = queue.get(name)?.shift();
      if (!w) return;
      w.grant();
    }
  };
  const release = (name: string) => {
    holder.set(name, null);
    next(name);
  };
  let tabs = 0;
  return {
    tab(): Locks & { crash(): void } {
      const tab = ++tabs;
      return {
        hold: (name, signal, onQueued) =>
          new Promise((held) => {
            if (holder.get(name) != null) onQueued?.();
            const w: Waiter = {
              tab,
              grant: () => {
                holder.set(name, tab);
                held();
                signal.addEventListener('abort', () => holder.get(name) === tab && release(name), { once: true });
              },
            };
            queue.set(name, [...(queue.get(name) ?? []), w]);
            next(name);
          }),
        released: (name) =>
          new Promise((free) => {
            const w: Waiter = { tab, grant: () => free() };
            queue.set(name, [...(queue.get(name) ?? []), w]);
            next(name);
          }),
        crash: () => {
          for (const [name, t] of holder) if (t === tab) release(name);
          for (const [name, list] of queue) queue.set(name, list.filter((w) => w.tab !== tab));
        },
      };
    },
  };
}

function island(locks: Locks, room = ROOM, { hang = false, view = VIEW } = {}) {
  const opens: boolean[] = [];
  const performed: ConsoleRequest[] = [];
  const side: IslandSide = {
    view: () => view,
    extras: () => DEFAULT_EXTRAS,
    perform: async (r) => {
      performed.push(r);
      if (hang) return new Promise<never>(() => {});
      return r.type === 'event' && r.event.type === 'phase/back' ? { code: 'no-previous-phase' } : null;
    },
  };
  const host = hostConsole(room, side, locks, (open) => opens.push(open));
  return { host, opens, performed, open: () => opens.at(-1) ?? false };
}

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const c of cleanup.splice(0)) c();
});
function track<T extends { close(): void }>(x: T): T {
  cleanup.push(() => x.close());
  return x;
}

describe('the console relay', () => {
  it('opens on hello, relays the facilitator view and the extras, and runs requests through the island', async () => {
    const b = browserLocks();
    const isl = island(b.tab());
    track(isl.host);
    const relay = track(new RelayRoom(ROOM, b.tab()));
    await vi.waitFor(() => expect(relay.status()).toBe('live'));
    expect(isl.open()).toBe(true);
    expect(relay.view()).toEqual(VIEW);
    expect(relay.toys.get().extras).toEqual(DEFAULT_EXTRAS);
    const advance: PlayerEvent = { type: 'phase/advance' };
    expect(await relay.dispatch(advance)).toBeNull();
    expect(await relay.dispatch({ type: 'phase/back' })).toEqual({ code: 'no-previous-phase' });
    expect(await relay.gather()).toBeNull();
    expect(await relay.setExtras({ throwPlayers: true })).toBeNull();
    expect(isl.performed).toEqual([
      { type: 'event', event: advance },
      { type: 'event', event: { type: 'phase/back' } },
      { type: 'gather' },
      { type: 'extras', extras: { throwPlayers: true } },
    ]);
  });

  it('reads an island tab from before T85, T84 and T83, which sends no topic notes, wrap-up answers or health check, as having none', async () => {
    const b = browserLocks();
    const { topicNotes: _none, confidence: _c, rating: _r, health: _h, ...old } = VIEW;
    track(island(b.tab(), ROOM, { view: old as PlayerView }).host);
    const relay = track(new RelayRoom(ROOM, b.tab()));
    await vi.waitFor(() => expect(relay.status()).toBe('live'));
    expect(relay.view()).toMatchObject({ topicNotes: {}, confidence: { kind: 'open', answered: 0 }, rating: { kind: 'open', answered: 0 }, health: { kind: 'off' } });
  });

  it('a goodbye from the console closes it on the island', async () => {
    const b = browserLocks();
    const isl = island(b.tab());
    track(isl.host);
    const relay = new RelayRoom(ROOM, b.tab());
    await vi.waitFor(() => expect(isl.open()).toBe(true));
    relay.close();
    await vi.waitFor(() => expect(isl.open()).toBe(false));
  });

  it('a console tab that dies without a goodbye closes it on the island', async () => {
    const b = browserLocks();
    const isl = island(b.tab());
    track(isl.host);
    const tab = b.tab();
    // Closed after the test only, so its channel cannot answer a later test's island.
    track(new RelayRoom(ROOM, tab));
    await vi.waitFor(() => expect(isl.open()).toBe(true));
    tab.crash();
    await vi.waitFor(() => expect(isl.open()).toBe(false));
  });

  it('an island that dies without a goodbye leaves the console waiting and answers what was pending offline', async () => {
    const b = browserLocks();
    const islandTab = b.tab();
    // The island never answers: perform hangs, as a tab mid-crash would.
    const isl = island(islandTab, ROOM, { hang: true });
    const relay = track(new RelayRoom(ROOM, b.tab()));
    await vi.waitFor(() => expect(relay.status()).toBe('live'));
    const pending = relay.dispatch({ type: 'phase/advance' });
    await vi.waitFor(() => expect(isl.performed).toHaveLength(1));
    islandTab.crash();
    await vi.waitFor(() => expect(relay.status()).toBe('waiting'));
    expect(await pending).toEqual({ code: 'offline' });
    expect(await relay.dispatch({ type: 'phase/advance' })).toEqual({ code: 'offline' });
    // The crashed tab's channel is gone with it; close it here only so later tests do not hear it.
    isl.host.close();
  });

  it('an island that stops hosting says goodbye, and a reloaded island is greeted again', async () => {
    const b = browserLocks();
    const first = island(b.tab());
    const relay = track(new RelayRoom(ROOM, b.tab()));
    await vi.waitFor(() => expect(relay.status()).toBe('live'));
    first.host.close();
    await vi.waitFor(() => expect(relay.status()).toBe('waiting'));
    const second = island(b.tab());
    track(second.host);
    await vi.waitFor(() => expect(second.open()).toBe(true));
    expect(relay.status()).toBe('live');
  });

  it('ignores another room on the same origin', async () => {
    const b = browserLocks();
    const other = island(b.tab(), OTHER);
    track(other.host);
    const relay = track(new RelayRoom(ROOM, b.tab()));
    await new Promise((r) => setTimeout(r, 50));
    expect(other.open()).toBe(false);
    expect(relay.status()).toBe('waiting');
  });

  it('a second console waits, says a console is open, and closing it leaves the live one driving', async () => {
    const b = browserLocks();
    const isl = island(b.tab());
    track(isl.host);
    const first = track(new RelayRoom(ROOM, b.tab()));
    await vi.waitFor(() => expect(isl.open()).toBe(true));
    const second = new RelayRoom(ROOM, b.tab());
    await vi.waitFor(() => expect(second.status()).toBe('blocked'));
    second.close();
    await new Promise((r) => setTimeout(r, 30));
    expect(isl.open()).toBe(true);
    expect(first.status()).toBe('live');
    expect(await first.dispatch({ type: 'phase/advance' })).toBeNull();
  });

  it('a second console takes over once the first closes', async () => {
    const b = browserLocks();
    const isl = island(b.tab());
    track(isl.host);
    const first = new RelayRoom(ROOM, b.tab());
    await vi.waitFor(() => expect(first.status()).toBe('live'));
    const second = track(new RelayRoom(ROOM, b.tab()));
    await vi.waitFor(() => expect(second.status()).toBe('blocked'));
    first.close();
    await vi.waitFor(() => expect(second.status()).toBe('live'));
    expect(isl.open()).toBe(true);
    expect(await second.dispatch({ type: 'phase/advance' })).toBeNull();
  });

  it('a console opened before any island is greeted once the island starts hosting', async () => {
    const b = browserLocks();
    const relay = track(new RelayRoom(ROOM, b.tab()));
    await new Promise((r) => setTimeout(r, 20));
    const isl = island(b.tab());
    track(isl.host);
    await vi.waitFor(() => expect(relay.status()).toBe('live'));
    await vi.waitFor(() => expect(isl.open()).toBe(true));
    expect(await relay.dispatch({ type: 'phase/advance' })).toBeNull();
    expect(isl.performed).toHaveLength(1);
  });

  it('answers a request from a console it does not know with offline, rather than dropping it', async () => {
    const b = browserLocks();
    const isl = island(b.tab());
    track(isl.host);
    const live = track(new RelayRoom(ROOM, b.tab()));
    await vi.waitFor(() => expect(live.status()).toBe('live'));
    const stranger = new BroadcastChannel(channelName(ROOM));
    cleanup.push(() => stranger.close());
    const answers: IslandMessage[] = [];
    stranger.onmessage = (e: MessageEvent) => answers.push(e.data);
    stranger.postMessage({ from: 'console', room: ROOM, console: 'someone-else', kind: 'request', id: 'r1', request: { type: 'event', event: { type: 'phase/advance' } } });
    await vi.waitFor(() => expect(answers.find((m) => m.kind === 'result')).toMatchObject({ kind: 'result', id: 'r1', error: { code: 'offline' } }));
    expect(isl.performed).toHaveLength(0);
  });

  it('names the console window by a hash of the room, never the room id', () => {
    const room = 'Jk5TdLlor3V8BQoLq9x0aA' as RoomId;
    expect(consoleWindowName(room)).toMatch(/^retro-console-[0-9a-f]{8}$/);
    expect(consoleWindowName(room)).not.toContain(room);
    expect(consoleWindowName(room)).toBe(consoleWindowName(room));
    expect(consoleWindowName(room)).not.toBe(consoleWindowName(OTHER));
  });
});
