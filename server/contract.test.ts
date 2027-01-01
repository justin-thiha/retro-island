// What every room host must do, driven over real sockets. The Node host always runs; the Worker runs
// under `wrangler dev` with CONTRACT_WORKER=1 (`npm run test:contract`), so `npm test` stays quick.
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { newFacToken, PALETTE, parseRoomCheck } from '../src/net/protocol';
import { DEFAULT_EXTRAS, sameExtras } from '../src/toys/extras';
import { REACTION_STEP_MS } from '../src/toys/reactions';
import { nodeHost, workerHost, type RunningHost, type StartHost } from './contractHosts';
import { roomIdOfSync } from './core';
import { DAY, joinFrame, joinFrameAt, linkJoinFrame, otherFac } from './roomkit';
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

  test('a malformed room id and any method but GET and POST answer 404', async () => {
    expect((await postCreate(host.base, newFacToken(), 'not-a-room')).status).toBe(404);
    expect((await fetch(`http://${roomUrl(host.base, 'not-a-room')}`)).status).toBe(404);
    expect((await fetch(`http://${roomUrl(host.base, roomIdOfSync(newFacToken()))}`, { method: 'PUT' })).status).toBe(404);
    expect((await fetch(`http://${host.base}/elsewhere`)).status).toBe(404);
    await expect(TestClient.open(host.base, 'not-a-room')).rejects.toThrow('404');
  });

  test('check: before joining, a page learns whether the room is open and which colours are taken, and nothing else', async () => {
    const { room, facToken } = await openRoomOn(host.base);
    const check = async (id: string = room) => {
      const reply = await fetch(`http://${roomUrl(host.base, id)}`, { headers: { Origin: 'https://retro.example' } });
      expect(reply.status).toBe(200);
      expect(['*', 'https://retro.example']).toContain(reply.headers.get('access-control-allow-origin'));
      expect(reply.headers.get('cache-control')).toBe('no-store');
      const body = await reply.text();
      expect(parseRoomCheck(body)).toEqual(JSON.parse(body));
      return JSON.parse(body);
    };
    expect(await check()).toEqual({ open: true, taken: [] });
    await TestClient.join(host.base, room, 'Ben', 3);
    const ana = await TestClient.join(host.base, room, 'Ana', 0);
    // Palette order, not the order they joined in.
    expect(await check()).toEqual({ open: true, taken: [PALETTE[0], PALETTE[3]] });
    await ana.claim(facToken);
    await ana.event({ type: 'room/close' });
    expect(await check()).toEqual({ open: false, taken: [] });
    expect(await check(roomIdOfSync(newFacToken()))).toEqual({ open: false, taken: [] });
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

  test('protocol window: below it is refused outdated, even in a closed room; no protocol and any from 2 on are welcomed', async () => {
    const { room } = await openRoomOn(host.base);
    for (const target of [room, roomIdOfSync(newFacToken())]) {
      const old = await TestClient.open(host.base, target);
      old.send(joinFrameAt(0, 'Old', 'Old'));
      expect((await old.next('refused')).reason).toBe('outdated');
      await old.untilClosed();
      expect(old.received.some((m) => m.type === 'welcome')).toBe(false);
    }
    for (const [i, protocol] of [undefined, 2, 3, 4].entries()) {
      const page = await TestClient.open(host.base, room);
      page.send(joinFrameAt(protocol, `P${i}`, `P${i}`, i));
      await page.next('welcome');
      page.close();
    }
  });

  test('a room on another format than classic tells a page from before formats to reload, joining or already in', async () => {
    const { room, facToken } = await openRoomOn(host.base);
    const ana = await TestClient.join(host.base, room, 'Ana', 0);
    await ana.claim(facToken);
    const inside = await TestClient.open(host.base, room);
    inside.send(joinFrameAt(undefined, 'Ben', 'Ben', 1));
    await inside.next('welcome');
    expect((await ana.event({ type: 'format/set', format: 'starfish' })).type).toBe('ack');
    expect((await inside.next('refused')).reason).toBe('outdated');
    await inside.untilClosed();
    expect((await ana.view('five columns', (v) => v.format.id === 'starfish')).format.columns).toHaveLength(5);

    const late = await TestClient.open(host.base, room);
    late.send(joinFrameAt(2, 'Cyd', 'Cyd', 2));
    expect((await late.next('refused')).reason).toBe('outdated');
    await late.untilClosed();
    expect((await TestClient.join(host.base, room, 'Ben', 1)).closed).toBe(false);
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

  test('reclaim: the facilitator link in a new browser resumes the same player and tells the old one', async () => {
    const { room, facToken } = await openRoomOn(host.base);
    const ana = await TestClient.join(host.base, room, 'Ana', 0);
    const ben = await TestClient.join(host.base, room, 'Ben', 1);
    await ana.claim(facToken);
    for (let i = 0; i < 2; i++) await ana.event({ type: 'phase/advance' });
    await ana.event({ type: 'card/add', column: 'ask', text: 'Who owns this?' });

    const laptop = await TestClient.open(host.base, room);
    laptop.send(linkJoinFrame('Laptop', 'Someone', 5, facToken));
    expect((await laptop.next('welcome')).you).toBe((await ana.next('welcome')).you);
    await laptop.claim(facToken);
    const view = await laptop.view('its own card', (v) => v.myCards.length === 1);
    expect(view.players).toHaveLength(2);
    expect(view.you.isFacilitator).toBe(true);
    expect((await ana.next('refused')).reason).toBe('reclaimed');
    await ana.untilClosed();
    // Frames reach Ben in order, so an answer to him means anything the reclaim sent him has arrived.
    await ben.event({ type: 'mood/log', mood: 2 });
    expect(ben.received.filter((m) => m.type === 'joined' || m.type === 'left')).toEqual([]);
    expect(JSON.stringify([ben.received, laptop.received])).not.toContain(facToken);
  });

  test('extras: the facilitator switches them for everyone, a player cannot, and a later joiner gets the set', async () => {
    const { room, facToken } = await openRoomOn(host.base);
    const ana = await TestClient.join(host.base, room, 'Ana', 0);
    const ben = await TestClient.join(host.base, room, 'Ben', 1);
    await ana.claim(facToken);
    expect((await ben.next('toys')).extras).toEqual(DEFAULT_EXTRAS);
    expect(await ben.extras({ grab: false })).toMatchObject({ type: 'reject', reason: { code: 'not-facilitator' } });
    expect((await ana.extras({ grab: false, throwPlayers: true })).type).toBe('ack');
    const want = { ...DEFAULT_EXTRAS, grab: false, throwPlayers: true };
    await ben.toys('the switched extras', (t) => sameExtras(t.extras, want));
    const cyd = await TestClient.join(host.base, room, 'Cyd', 2);
    expect((await cyd.next('toys')).extras).toEqual(want);
  });

  test('react: one on the island names its sender to everyone, one on the board only counts, and one a second is the limit', async () => {
    const { room, facToken } = await openRoomOn(host.base);
    const ana = await TestClient.join(host.base, room, 'Ana', 0);
    const ben = await TestClient.join(host.base, room, 'Ben', 1);
    await ana.claim(facToken);
    const { you } = await ben.next('welcome');
    expect((await ben.react('clap', 'head')).type).toBe('ack');
    for (const c of [ana, ben]) expect(await c.next('reaction')).toEqual({ type: 'reaction', player: you, reaction: 'clap' });
    expect(await ben.react('clap', 'head')).toMatchObject({ type: 'reject', reason: { code: 'too-soon' } });
    expect(await ana.react('clap', 'board')).toMatchObject({ type: 'reject', reason: { code: 'no-topic' } });

    for (let i = 0; i < 2; i++) await ana.event({ type: 'phase/advance' });
    await ben.event({ type: 'card/add', column: 'well', text: 'a card' });
    await ana.event({ type: 'cards/reveal', force: true });
    const card = (await ana.view('the card', (v) => v.cards.length === 1)).cards[0]!.id;
    await ana.event({ type: 'crystal/place', card });
    expect((await ana.react('heart', 'board')).type).toBe('ack');
    const counts = { target: { kind: 'crystal', card }, counts: { heart: 1 } };
    // A new target's first count waits up to two steps.
    const wait = 2 * REACTION_STEP_MS + 5_000;
    for (const c of [ana, ben]) expect((await c.toys('the count', (t) => t.reactionCounts !== undefined, wait)).reactionCounts).toEqual(counts);
    expect(ben.received.filter((m) => m.type === 'reaction')).toHaveLength(1);
  }, 2 * REACTION_STEP_MS + 10_000);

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
