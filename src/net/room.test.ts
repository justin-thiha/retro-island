import { afterEach, expect, test, vi } from 'vitest';
import { WebSocketServer } from 'ws';
import { PALETTE, PROTOCOL, type FacToken, type PlayerToken, type Pose, type RoomId } from './protocol';
import { joinRoom, WELCOME_TIMEOUT_MS, type RoomClient, type RoomStatus } from './room';
import type { Initials } from '../retro/types';

// The real client, retrying sooner than its three seconds.
vi.mock('partysocket', async (original) => {
  const { default: PartySocket } = await original<typeof import('partysocket')>();
  return {
    default: class extends PartySocket {
      constructor(options: ConstructorParameters<typeof PartySocket>[0]) {
        super({ ...options, minReconnectionDelay: 20 });
      }
    },
  };
});

const cleanup: (() => unknown)[] = [];
afterEach(async () => {
  for (const undo of cleanup.splice(0).reverse()) await undo();
  vi.unstubAllGlobals();
});

const WELCOME = JSON.stringify({ type: 'welcome', you: 'player000001', players: [], spawn: { x: 0, z: 0 } });

/**
 * A room server that answers each join with `reply` (a welcome by default, nothing when it returns
 * null), sends `after` behind it, refuses every claim, and keeps the frame types of each connection and every join, in order.
 */
function listen(
  port: number,
  reply: (connection: number) => string | null = () => WELCOME,
  after: readonly string[] = [],
): Promise<{ port: number; connections: string[][]; joins: unknown[]; stop(): Promise<void> }> {
  const server = new WebSocketServer({ port, host: '127.0.0.1' });
  const connections: string[][] = [];
  const joins: unknown[] = [];
  server.on('connection', (ws) => {
    const frames: string[] = [];
    const index = connections.push(frames) - 1;
    ws.on('message', (data) => {
      const frame = JSON.parse(data.toString()) as { type: string; id?: string; x?: number };
      frames.push(frame.type === 'pos' ? `pos ${frame.x}` : frame.type);
      if (frame.type === 'claim') ws.send(JSON.stringify({ type: 'reject', id: frame.id, reason: { code: 'not-facilitator' } }));
      if (frame.type !== 'join') return;
      joins.push(frame);
      const answer = reply(index);
      if (answer !== null) ws.send(answer);
      for (const frame of after) ws.send(frame);
    });
  });
  const stop = () =>
    new Promise<void>((resolve) => {
      for (const ws of server.clients) ws.terminate();
      server.close(() => resolve());
    });
  return new Promise((resolve) => server.once('listening', () => resolve({ port: (server.address() as { port: number }).port, connections, joins, stop })));
}

const identity = { token: 'token' as PlayerToken, name: 'Ana', initials: 'AN' as Initials, colour: PALETTE[0] };

function statuses(room: RoomClient): RoomStatus[] {
  const seen: RoomStatus[] = [room.getView().status];
  room.subscribe(() => {
    const { status } = room.getView();
    if (seen.at(-1) !== status) seen.push(status);
  });
  return seen;
}

const at = (x: number): Pose => ({ x, y: 0, z: 0, ry: 0, moving: true });

test('a pose made while the socket is down is never sent, and the next one follows join', async () => {
  // joinRoom installs its dev hooks on window.
  vi.stubGlobal('window', {});
  const first = await listen(0);
  const room: RoomClient = joinRoom({
    host: `127.0.0.1:${first.port}`,
    roomId: 'room' as RoomId,
    identity,
    facToken: null, resume: false,
  });
  cleanup.push(() => room.close());
  await expect.poll(() => room.getView().you).not.toBeNull();
  room.sendPose(at(1), 1000);
  await expect.poll(() => first.connections[0]).toEqual(['join', 'busy', 'pos 1']);

  await first.stop();
  await expect.poll(() => room.getView().status).toBe('connecting');
  for (let i = 0; i < 20; i++) room.sendPose(at(2 + i), 2000 + i * 200);

  const second = await listen(first.port);
  cleanup.push(() => second.stop());
  await expect.poll(() => room.getView().status).toBe('open');
  room.sendPose(at(99), 10_000);
  await expect.poll(() => second.connections.at(-1)).toEqual(['join', 'busy', 'pos 99']);
});

test('join carries an opened facilitator token until the server refuses it, and says when it is a reconnect', async () => {
  vi.stubGlobal('window', {});
  const first = await listen(0);
  const identity = { token: 'token' as PlayerToken, name: 'Ana', initials: 'AN' as Initials, colour: PALETTE[0] };
  const stored = { ...identity, note: 'kept in storage by another build' };
  const room = joinRoom({ host: `127.0.0.1:${first.port}`, roomId: 'room' as RoomId, identity: stored, facToken: 'fac' as FacToken, resume: true });
  cleanup.push(() => room.close());
  await expect.poll(() => room.getView().claimRejected).toBe(true);
  expect(first.joins).toEqual([{ type: 'join', protocol: PROTOCOL, ...identity, facToken: 'fac' }]);

  await first.stop();
  const second = await listen(first.port);
  cleanup.push(() => second.stop());
  await expect.poll(() => second.joins).toEqual([{ type: 'join', protocol: PROTOCOL, ...identity, reconnect: true }]);
});

test('the browser that created the room claims with its token but does not join with it', async () => {
  vi.stubGlobal('window', {});
  const server = await listen(0);
  cleanup.push(() => server.stop());
  const identity = { token: 'token' as PlayerToken, name: 'Ana', initials: 'AN' as Initials, colour: PALETTE[0] };
  const room = joinRoom({ host: `127.0.0.1:${server.port}`, roomId: 'room' as RoomId, identity, facToken: 'fac' as FacToken, resume: false });
  cleanup.push(() => room.close());
  await expect.poll(() => server.connections.at(-1)).toEqual(['join', 'busy', 'claim']);
  expect(server.joins).toEqual([{ type: 'join', protocol: PROTOCOL, ...identity }]);
});

test('a join the server ignores stalls, reconnects, and stays stalled until a welcome', async () => {
  vi.stubGlobal('window', {});
  const server = await listen(0, (connection) => (connection === 0 ? null : WELCOME));
  cleanup.push(() => server.stop());
  const room = joinRoom({ host: `127.0.0.1:${server.port}`, roomId: 'room' as RoomId, identity, facToken: null, resume: false });
  cleanup.push(() => room.close());
  const seen = statuses(room);

  await expect.poll(() => room.getView().status).toBe('joining');
  await expect.poll(() => room.getView().status, { timeout: WELCOME_TIMEOUT_MS + 2000 }).toBe('open');
  expect(server.connections).toHaveLength(2);
  expect(seen).toEqual(['connecting', 'joining', 'stalled', 'open']);
}, 20_000);

test('a refusal the client does not know is final and stops reconnecting', async () => {
  vi.stubGlobal('window', {});
  const server = await listen(0, () => JSON.stringify({ type: 'refused', reason: 'from-the-future' }));
  cleanup.push(() => server.stop());
  const room = joinRoom({ host: `127.0.0.1:${server.port}`, roomId: 'room' as RoomId, identity, facToken: null, resume: false });
  cleanup.push(() => room.close());

  await expect.poll(() => room.getView().status).toBe('refused');
  expect(room.getView().refusal).toEqual({ reason: 'unrecognised' });
  await new Promise((r) => setTimeout(r, 300));
  expect(server.connections).toHaveLength(1);
});

test('a launch goes to the page of the player it throws as their own, and to every other page with who it is', async () => {
  vi.stubGlobal('window', {});
  const v = { x: 1, y: 9, z: -3 };
  const launch = (player: string) => JSON.stringify({ type: 'launch', player, v });
  const server = await listen(0, () => WELCOME, [launch('player000002'), launch('player000001')]);
  cleanup.push(() => server.stop());
  const room = joinRoom({ host: `127.0.0.1:${server.port}`, roomId: 'room' as RoomId, identity, facToken: null, resume: false });
  cleanup.push(() => room.close());
  const heard: unknown[] = [];
  room.onLaunch((own) => heard.push(['own', own]));
  room.onRemoteLaunch((player, theirs) => heard.push([player, theirs]));
  await expect.poll(() => heard).toEqual([['player000002', v], ['own', v]]);
});
