// What every room host must do, driven over real sockets. The Node host always runs; the Worker runs
// under `wrangler dev` with CONTRACT_WORKER=1 (`npm run test:contract`), so `npm test` stays quick.
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { newFacToken } from '../src/net/protocol';
import { nodeHost, workerHost, type RunningHost, type StartHost } from './contractHosts';
import { roomIdOfSync } from './core';
import { DAY, joinFrame, otherFac } from './roomkit';
import { openRoomOn, postCreate, roomUrl, TestClient } from './testClient';

const HOSTS: [string, StartHost][] = [['Node', nodeHost]];
if (process.env.CONTRACT_WORKER) HOSTS.push(['Worker', workerHost]);

describe.each(HOSTS)('%s room host', (_name, start) => {
  let host: RunningHost;
  beforeAll(async () => {
    host = await start({ ttlMs: DAY });
  }, 90_000);
  afterAll(() => host?.stop(), 30_000);

  test('create: 201, then 200 for a retry, 403 for a token of another room, 400 for nonsense', async () => {
    const fac = newFacToken();
    const room = roomIdOfSync(fac);
    expect((await postCreate(host.base, fac)).status).toBe(201);
    expect((await postCreate(host.base, fac)).status).toBe(200);
    expect((await postCreate(host.base, otherFac('someone else'), room)).status).toBe(403);
    expect((await postCreate(host.base, fac, room, { body: 'not json' })).status).toBe(400);
  });

  test('a malformed room id and any method but POST answer 404', async () => {
    expect((await postCreate(host.base, newFacToken(), 'not-a-room')).status).toBe(404);
    expect((await fetch(`http://${roomUrl(host.base, roomIdOfSync(newFacToken()))}`)).status).toBe(404);
    expect((await fetch(`http://${host.base}/elsewhere`)).status).toBe(404);
    await expect(TestClient.open(host.base, 'not-a-room')).rejects.toThrow('404');
  });

  test('a browser preflight for a create is allowed', async () => {
    const headers = { Origin: 'https://retro.example', 'Access-Control-Request-Method': 'POST' };
    const reply = await postCreate(host.base, newFacToken(), undefined, { method: 'OPTIONS', body: null, headers });
    expect(reply.ok).toBe(true);
    expect(['*', 'https://retro.example']).toContain(reply.headers.get('access-control-allow-origin'));
  });

  test('join: welcome, a view, and everyone else is told; an unknown room refuses', async () => {
    const { room } = await openRoomOn(host.base);
    const ana = await TestClient.join(host.base, room, 'Ana', 0);
    const ben = await TestClient.join(host.base, room, 'Ben', 1);
    expect((await ana.next('joined')).player.name).toBe('Ben');
    expect((await ben.next('welcome')).players).toHaveLength(2);
    await ben.view('both players', (v) => v.players.length === 2);
    ben.close();
    expect((await ana.next('left')).id).toBe((await ben.next('welcome')).you);

    const lost = await TestClient.open(host.base, roomIdOfSync(newFacToken()));
    lost.send(joinFrame('Ana', 'Ana'));
    expect((await lost.next('refused')).reason).toBe('room-closed');
    await lost.untilClosed();
  });

  test('positions reach the other player', async () => {
    const { room } = await openRoomOn(host.base);
    const ana = await TestClient.join(host.base, room, 'Ana', 0);
    const ben = await TestClient.join(host.base, room, 'Ben', 1);
    ana.send(JSON.stringify({ type: 'pos', x: 3, y: 0, z: 4, ry: 1, moving: true }));
    await expect.poll(() => ben.received.some((m) => m.type === 'snapshot' && m.players.some((p) => p.x === 3 && p.z === 4))).toBe(true);
  });

  test('reveal: card text stays with its writer until the facilitator reveals, and never names them', async () => {
    const { room, facToken } = await openRoomOn(host.base);
    const ana = await TestClient.join(host.base, room, 'Ana', 0);
    const ben = await TestClient.join(host.base, room, 'Ben', 1);
    await ana.claim(facToken);
    for (let i = 0; i < 2; i++) expect((await ana.event({ type: 'phase/advance' })).type).toBe('ack');
    expect((await ben.event({ type: 'card/add', column: 'well', text: 'Pairing helped' })).type).toBe('ack');
    // Frames reach Ana in order, so an answer to her means anything Ben's card sent her has already arrived.
    await ana.event({ type: 'mood/log', mood: 2 });
    expect(JSON.stringify(ana.received)).not.toContain('Pairing helped');

    expect((await ben.event({ type: 'cards/reveal', force: true })).type).toBe('reject');
    expect((await ana.event({ type: 'cards/reveal', force: true })).type).toBe('ack');
    const view = await ana.view('the revealed card', (v) => v.cards.length === 1);
    expect(view.cards[0]).toMatchObject({ text: 'Pairing helped' });
    expect(JSON.stringify(view.cards)).not.toContain((await ben.next('welcome')).you);
  });

  test('reconnect: the same token takes over as the same player with their cards', async () => {
    const { room, facToken } = await openRoomOn(host.base);
    const first = await TestClient.join(host.base, room, 'Ana', 0);
    await first.claim(facToken);
    for (let i = 0; i < 2; i++) await first.event({ type: 'phase/advance' });
    await first.event({ type: 'card/add', column: 'ask', text: 'Who owns this?' });

    const second = await TestClient.join(host.base, room, 'Ana', 0);
    expect((await second.next('welcome')).you).toBe((await first.next('welcome')).you);
    const view = await second.view('its own card', (v) => v.myCards.length === 1);
    expect(view.players).toHaveLength(1);
    expect((await first.next('refused')).reason).toBe('replaced');
    await first.untilClosed();
  });

  test('hostile frames change nothing and leave the room serving', async () => {
    const { room } = await openRoomOn(host.base);
    const ana = await TestClient.join(host.base, room, 'Ana', 0);
    const mallory = await TestClient.open(host.base, room);
    for (const frame of ['', 'not json', '[]', '{"type":"join"}', '{"type":"__proto__"}', 'x'.repeat(20_000), Buffer.from([0, 255, 1])]) mallory.send(frame);
    mallory.send(joinFrame('Mal', 'Mal', 2));
    await mallory.next('welcome');
    mallory.send('{"type":"event","id":"AAAAAAAAAAAAAAAA","event":{"type":"retro/explode"}}');
    expect((await mallory.event({ type: 'phase/advance' })).type).toBe('reject');
    expect((await ana.view('a room of two', (v) => v.players.length === 2)).phase).toBe('context');
  });

  test('close: the facilitator closes the room for everyone and the link is dead', async () => {
    const { room, facToken } = await openRoomOn(host.base);
    const ana = await TestClient.join(host.base, room, 'Ana', 0);
    const ben = await TestClient.join(host.base, room, 'Ben', 1);
    await ana.claim(facToken);
    expect((await ana.event({ type: 'room/close' })).type).toBe('ack');
    expect((await ben.next('refused')).reason).toBe('room-closed');
    await ben.untilClosed();
    // 201, not 200: nothing of the old room was left to find.
    expect((await postCreate(host.base, facToken)).status).toBe(201);
  });
});

describe.each(HOSTS)('%s room host, time to live', (_name, start) => {
  let host: RunningHost;
  beforeAll(async () => {
    host = await start({ ttlMs: 2500 });
  }, 90_000);
  afterAll(() => host?.stop(), 30_000);

  test('the room is wiped when its time runs out', async () => {
    const { room, facToken } = await openRoomOn(host.base);
    const ana = await TestClient.join(host.base, room, 'Ana', 0);
    expect(ana.closed).toBe(false);
    expect((await ana.next('refused')).reason).toBe('room-closed');
    await ana.untilClosed();
    expect((await postCreate(host.base, facToken)).status).toBe(201);
  });
});
