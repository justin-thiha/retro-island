import { afterEach, expect, test, vi } from 'vitest';
import { WebSocketServer } from 'ws';
import { PALETTE, type PlayerToken, type Pose, type RoomId } from './protocol';
import { joinRoom, type RoomClient } from './room';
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

/** A room server that welcomes whoever joins and keeps the frame types of each connection, in order. */
function listen(port: number): Promise<{ port: number; connections: string[][]; stop(): Promise<void> }> {
  const server = new WebSocketServer({ port, host: '127.0.0.1' });
  const connections: string[][] = [];
  server.on('connection', (ws) => {
    const frames: string[] = [];
    connections.push(frames);
    ws.on('message', (data) => {
      const frame = JSON.parse(data.toString()) as { type: string; x?: number };
      frames.push(frame.type === 'pos' ? `pos ${frame.x}` : frame.type);
      if (frame.type === 'join') ws.send(JSON.stringify({ type: 'welcome', you: 'player000001', players: [], spawn: { x: 0, z: 0 } }));
    });
  });
  const stop = () =>
    new Promise<void>((resolve) => {
      for (const ws of server.clients) ws.terminate();
      server.close(() => resolve());
    });
  return new Promise((resolve) => server.once('listening', () => resolve({ port: (server.address() as { port: number }).port, connections, stop })));
}

const at = (x: number): Pose => ({ x, y: 0, z: 0, ry: 0, moving: true });

test('a pose made while the socket is down is never sent, and the next one follows join', async () => {
  // joinRoom installs its dev hooks on window.
  vi.stubGlobal('window', {});
  const first = await listen(0);
  const room: RoomClient = joinRoom({
    host: `127.0.0.1:${first.port}`,
    roomId: 'room' as RoomId,
    identity: { token: 'token' as PlayerToken, name: 'Ana', initials: 'AN' as Initials, colour: PALETTE[0] },
    facToken: null,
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
