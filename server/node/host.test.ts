import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { encodeCreateRequest, encodeEvent, newEventId, newFacToken, type RoomId } from '../../src/net/protocol';
import { roomIdOfSync } from '../core';
import { DAY, otherFac } from '../roomkit';
import { openRoomOn, postCreate, TestClient } from '../testClient';
import { loadClient } from './client';
import { startHost, type HostOptions, type RoomHost } from './host';
import { fileStore, memoryStore, storeFrom, type Store } from './store';

const cleanup: (() => unknown)[] = [];
afterEach(async () => {
  for (const undo of cleanup.splice(0).reverse()) await undo();
});

async function host(options: Partial<HostOptions> = {}): Promise<{ base: string; host: RoomHost }> {
  const started = await startHost({ store: memoryStore(), ttlMs: DAY, origins: ['https://retro.example'], port: 0, hostname: '127.0.0.1', log: () => {}, ...options });
  cleanup.push(() => started.close());
  return { base: `127.0.0.1:${started.port}`, host: started };
}

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'rooms-'));
  cleanup.push(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const health = async (base: string) => (await fetch(`http://${base}/health`)).json();

describe('Node room host', () => {
  test('health answers without an origin and counts rooms with someone in them', async () => {
    const { base } = await host();
    expect(await health(base)).toEqual({ ok: true, occupiedRooms: 0 });
    const { room } = await openRoomOn(base);
    expect(await health(base)).toEqual({ ok: true, occupiedRooms: 0 });
    const ana = await TestClient.join(base, room, 'Ana', 0);
    expect(await health(base)).toEqual({ ok: true, occupiedRooms: 1 });
    expect((await fetch(`http://${base}/health?t=1`)).status).toBe(200);
    ana.close();
    await expect.poll(() => health(base)).toEqual({ ok: true, occupiedRooms: 0 });
  });

  test('only allowed origins may create or join, and they get CORS headers', async () => {
    const { base } = await host();
    const good = { headers: { Origin: 'https://retro.example' } };
    const bad = { headers: { Origin: 'https://evil.example' } };
    const fac = newFacToken();
    const refused = await postCreate(base, fac, undefined, bad);
    expect([refused.status, refused.headers.get('access-control-allow-origin')]).toEqual([403, null]);
    const made = await postCreate(base, fac, undefined, good);
    expect([made.status, made.headers.get('access-control-allow-origin')]).toEqual([201, 'https://retro.example']);
    await expect(TestClient.open(base, roomIdOfSync(fac), bad.headers)).rejects.toThrow('403');
    (await TestClient.open(base, roomIdOfSync(fac), good.headers)).close();
  });

  test('a request target no URL parser accepts does not stop the host', async () => {
    const { base } = await host();
    for (const target of ['//', '/parties/retro-room/%']) {
      for (const upgrade of ['', 'Connection: Upgrade\r\nUpgrade: websocket\r\n']) {
        const reply = await new Promise<string>((resolve, reject) => {
          const socket = connect(Number(base.split(':')[1]), '127.0.0.1', () => socket.write(`GET ${target} HTTP/1.1\r\nHost: x\r\n${upgrade}\r\n`));
          socket.once('data', (d) => {
            socket.destroy();
            resolve(String(d));
          });
          socket.once('error', reject);
        });
        expect(reply).toMatch(/^HTTP\/1\.1 404/);
      }
    }
    expect(await health(base)).toMatchObject({ ok: true });
  });

  test('a body or a frame past the limit is refused and the room keeps serving', async () => {
    const { base } = await host();
    const { room, facToken } = await openRoomOn(base);
    expect((await postCreate(base, facToken, room, { body: 'x'.repeat(70_000) })).status).toBe(413);
    const ana = await TestClient.join(base, room, 'Ana', 0);
    const mallory = await TestClient.open(base, room);
    mallory.send('x'.repeat(70_000));
    await mallory.untilClosed();
    expect((await ana.event({ type: 'mood/log', mood: 2 })).type).toBe('ack');
  });

  test('a room that expires with nobody in it is forgotten, not only wiped', async () => {
    const memory = memoryStore();
    let loads = 0;
    const store: Store = { ...memory, load: (id) => (loads++, memory.load(id)) };
    const { base } = await host({ store, ttlMs: 300 });
    const { facToken } = await openRoomOn(base);
    await expect.poll(() => memory.list()).toEqual([]);
    const before = loads;
    expect((await postCreate(base, facToken)).status).toBe(201);
    expect(loads).toBe(before + 1);
  });

  test('every expired room is wiped, even when its timer fires early', async () => {
    const memory = memoryStore();
    const slow = (work: () => Promise<void>) => new Promise<void>((r) => setTimeout(r, 5)).then(work);
    const store: Store = { ...memory, save: (id, record) => slow(() => memory.save(id, record)), wipe: (id) => slow(() => memory.wipe(id)) };
    const { base } = await host({ store, ttlMs: 400 });
    await Promise.all(Array.from({ length: 150 }, () => openRoomOn(base)));
    await new Promise((r) => setTimeout(r, 1200));
    expect(await memory.list()).toEqual([]);
  });

  test('a request caught by a shutdown opens no room', async () => {
    const memory = memoryStore();
    let release = () => {};
    let held: Promise<void> | null = null;
    const store: Store = { ...memory, save: async (id, record) => (await held, memory.save(id, record)) };
    const { base, host: running } = await host({ store });
    const { room } = await openRoomOn(base);
    const ana = await TestClient.join(base, room, 'Ana', 0);
    const late = connect(Number(base.split(':')[1]), '127.0.0.1');
    const body = encodeCreateRequest(otherFac('late'));
    late.write(`POST /parties/retro-room/${roomIdOfSync(otherFac('late'))} HTTP/1.1\r\nHost: x\r\nContent-Length: ${body.length}\r\n\r\n`);
    held = new Promise((r) => (release = r));
    ana.send(encodeEvent(newEventId(), { type: 'mood/log', mood: 2 })!);
    await new Promise((r) => setTimeout(r, 200));
    const closed = running.close();
    const reply = new Promise<string>((resolve) => late.once('data', (d) => resolve(String(d))));
    late.write(body);
    expect(await reply).toMatch(/^HTTP\/1\.1 503/);
    release();
    await closed;
    expect(await memory.list()).toEqual([room]);
  });

  test('nothing is sent before its record is stored', async () => {
    const memory = memoryStore();
    let release = () => {};
    let held: Promise<void> | null = null;
    const store: Store = {
      ...memory,
      async save(id, record) {
        await held;
        await memory.save(id, record);
      },
    };
    const { base } = await host({ store });
    const { room } = await openRoomOn(base);
    const ana = await TestClient.join(base, room, 'Ana', 0);
    // Refused, but its answer comes after everything the join sent.
    await ana.event({ type: 'phase/advance' });
    const before = ana.received.length;
    held = new Promise((r) => (release = r));
    const answered = ana.event({ type: 'mood/log', mood: 2 });
    await new Promise((r) => setTimeout(r, 300));
    expect(ana.received.length).toBe(before);
    release();
    expect((await answered).type).toBe('ack');
  });

  test('a failed write sends nothing, drops the sockets, and the room comes back as last stored', async () => {
    const memory = memoryStore();
    let broken = false;
    const store: Store = { ...memory, save: (id, record) => (broken ? Promise.reject(new Error('disk full')) : memory.save(id, record)) };
    const { base } = await host({ store });
    const { room } = await openRoomOn(base);
    const ana = await TestClient.join(base, room, 'Ana', 0);
    await ana.view('a first view', () => true);
    broken = true;
    void ana.event({ type: 'mood/log', mood: 2 }).catch(() => {});
    await ana.untilClosed();
    expect(ana.received.some((m) => m.type === 'ack')).toBe(false);
    broken = false;
    const back = await TestClient.join(base, room, 'Ana', 0);
    expect((await back.view('the stored state', () => true)).mood).toMatchObject({ mine: null });
  });
});

describe('Node room host with a client folder', () => {
  function clientDir(): string {
    const dir = tempDir();
    mkdirSync(join(dir, 'models'));
    writeFileSync(join(dir, 'retro-island.js'), 'export const mounted = 1;');
    writeFileSync(join(dir, 'retro-island.css'), 'body { margin: 0 }');
    writeFileSync(join(dir, 'models/tree.glb'), Buffer.from([0, 255, 1]));
    writeFileSync(join(dir, 'notes.txt'), 'not for browsers');
    writeFileSync(join(dir, 'THIRD-PARTY-LICENSES.txt'), '# Licenses');
    return dir;
  }

  test('serves the embed build to allowed origins, models included', async () => {
    const { base } = await host({ client: loadClient(clientDir()) });
    const get = (path: string, init?: RequestInit) => fetch(`http://${base}${path}`, init);
    const origin = { Origin: 'https://retro.example' };

    const script = await get('/client/retro-island.js?v=1', { headers: origin });
    expect([script.status, script.headers.get('content-type'), script.headers.get('access-control-allow-origin')]).toEqual([200, 'text/javascript', 'https://retro.example']);
    expect([script.headers.get('content-encoding'), script.headers.get('vary')]).toEqual(['gzip', 'Origin, Accept-Encoding']);
    expect(await script.text()).toBe('export const mounted = 1;');
    const model = await get('/client/models/tree.glb', { headers: { ...origin, 'Accept-Encoding': 'identity' } });
    expect([...new Uint8Array(await model.arrayBuffer())]).toEqual([0, 255, 1]);
    expect(model.headers.get('content-encoding')).toBeNull();
    // A stylesheet link sends no Origin.
    expect((await get('/client/retro-island.css')).status).toBe(200);
    const notices = await get('/client/THIRD-PARTY-LICENSES.txt');
    expect([notices.status, notices.headers.get('content-type'), await notices.text()]).toEqual([200, 'text/plain; charset=utf-8', '# Licenses']);
    expect((await get('/client/retro-island.js', { headers: { Origin: 'https://evil.example' } })).status).toBe(403);

    const etag = script.headers.get('etag') ?? '';
    expect((await get('/client/retro-island.js', { headers: { ...origin, 'If-None-Match': `"older", ${etag}` } })).status).toBe(304);
    const head = await get('/client/retro-island.js', { method: 'HEAD' });
    expect([head.status, await head.text()]).toEqual([200, '']);
  });

  test('serves nothing else', async () => {
    const { base } = await host({ client: loadClient(clientDir()) });
    for (const path of ['/client/', '/client/notes.txt', '/client/%2e%2e/secret', '/client/models'])
      expect((await fetch(`http://${base}${path}`)).status, path).toBe(404);
    expect((await fetch(`http://${base}/client/retro-island.js`, { method: 'POST' })).status).toBe(404);
    const { base: roomsOnly } = await host();
    expect((await fetch(`http://${roomsOnly}/client/retro-island.js`)).status).toBe(404);
  });

  test('refuses to start from a folder without the build', () => {
    expect(() => loadClient(tempDir())).toThrow('npm run build:embed');
  });
});

describe('Node room host on a file store', () => {
  test('a room survives a restart, and closing it leaves no file', async () => {
    const dir = tempDir();
    const one = await host({ store: fileStore(dir) });
    const { room, facToken } = await openRoomOn(one.base);
    const ana = await TestClient.join(one.base, room, 'Ana', 0);
    await ana.claim(facToken);
    expect((await ana.event({ type: 'mood/log', mood: 4 })).type).toBe('ack');
    await one.host.close();
    expect(readdirSync(dir)).toEqual([`${room}.json`]);
    expect(readFileSync(join(dir, `${room}.json`), 'utf8')).not.toContain(facToken);

    const two = await host({ store: fileStore(dir) });
    const back = await TestClient.join(two.base, room, 'Ana', 0);
    expect((await back.view('the saved mood', () => true)).mood).toMatchObject({ mine: 4 });
    await back.event({ type: 'room/close' });
    await back.untilClosed();
    await expect.poll(() => readdirSync(dir)).toEqual([]);
  });

  test('a room whose time ran out while the host was down is wiped at start, with no visitor', async () => {
    const dir = tempDir();
    const one = await host({ store: fileStore(dir) });
    await openRoomOn(one.base);
    await one.host.close();
    expect(readdirSync(dir)).toHaveLength(1);
    await host({ store: fileStore(dir), ttlMs: 1 });
    expect(readdirSync(dir)).toEqual([]);
  });

  test('a stored room nobody opens is still wiped on time after a restart', async () => {
    const dir = tempDir();
    const one = await host({ store: fileStore(dir), ttlMs: 1500 });
    await openRoomOn(one.base);
    await one.host.close();
    await host({ store: fileStore(dir), ttlMs: 1500 });
    expect(readdirSync(dir)).toHaveLength(1);
    await expect.poll(() => readdirSync(dir), { timeout: 5000 }).toEqual([]);
  });

  test('a half-written record from a crash is removed at start, and only a room id names a file', async () => {
    const dir = tempDir();
    writeFileSync(join(dir, 'AAAAAAAAAAAAAAAAAAAAAA.json.tmp'), '{"cards":');
    await host({ store: fileStore(dir) });
    expect(readdirSync(dir)).toEqual([]);
    await expect(fileStore(dir).load('../secrets' as RoomId)).rejects.toThrow('room id');
  });

  test('ROOM_STORE picks the store, and a typo is refused', async () => {
    const dir = tempDir();
    await storeFrom(`file:${dir}`).save('AAAAAAAAAAAAAAAAAAAAAA' as RoomId, '{}');
    expect(readdirSync(dir)).toEqual(['AAAAAAAAAAAAAAAAAAAAAA.json']);
    expect(await storeFrom(undefined).list()).toEqual([]);
    expect(() => storeFrom('files:/rooms')).toThrow('ROOM_STORE');
  });
});
