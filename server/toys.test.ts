import { describe, expect, test } from 'vitest';
import { encode, parseServerMessage, type EventId, type ServerMessage, type WireCarry } from '../src/net/protocol';
import type { PlayerView } from '../src/retro/project';
import type { CardId, PlayerEvent } from '../src/retro/types';
import { DEFAULT_EXTRAS, type Extras } from '../src/toys/extras';
import { island, land, THROW_SPEED_MAX, type Throw } from '../src/toys/arc';
import { toCarry } from '../src/net/toys';
import { handPoint, KINDS, spotAt, type ToyRef } from '../src/toys/model';
import { heightAt } from '../src/world/ground/height';
import { RoomCore, type Delivery, type Step } from './core';
import { DAY, FAC, idOf, joinFrame, openRoom, ROOM } from './roomkit';

let eventCount = 0;
const eid = (): EventId => `00000000-0000-4000-8000-${String(++eventCount).padStart(12, '0')}` as EventId;

type Toys = Extract<ServerMessage, { type: 'toys' }>;
const CONNS = ['c1', 'c2', 'c3'];
const isToys = (m: ServerMessage): m is Toys => m.type === 'toys';
const toysIn = (out: readonly Delivery[]): Toys[] => out.map((d) => d.msg).filter(isToys);
const to = (out: readonly Delivery[], conn: string) => out.filter((d) => d.to.includes(conn)).map((d) => d.msg);

const STAND = { x: 16, z: -8 };
const poseAt = (x: number, z: number) => ({ x, y: heightAt(x, z), z, ry: Math.PI / 2 });

function clusterRoom(core: RoomCore = openRoom({ random: () => 0.5 })) {
  const views: Record<string, PlayerView> = {};
  let now = 1;
  const record = (step: Step) => {
    for (const d of step.out) if (d.msg.type === 'view') for (const c of d.to) views[c] = d.msg.view;
    return step;
  };
  const raw = (conn: string, msg: Parameters<typeof encode>[0], at = now) => record(core.receive(conn, encode(msg), at));
  const send = (conn: string, event: PlayerEvent, id = eid()) => raw(conn, { type: 'event', id, event });
  ['Ana', 'Ben', 'Cyd'].forEach((name, i) => record(core.receive(`c${i + 1}`, joinFrame(name.toLowerCase(), name, i), 0)));
  raw('c1', { type: 'claim', id: eid(), facToken: FAC });
  send('c1', { type: 'phase/advance' });
  send('c1', { type: 'phase/advance' });
  for (const [conn, text] of [['c2', 'ben one'], ['c2', 'ben two'], ['c3', 'cyd one'], ['c3', 'cyd two']] as const) {
    send(conn, { type: 'card/add', column: 'well', text });
  }
  send('c1', { type: 'cards/reveal', force: false });
  send('c1', { type: 'phase/advance' });
  for (const c of CONNS) raw(c, { type: 'pos', moving: false, ...poseAt(STAND.x, STAND.z) });
  core.tick(now);

  const card = (text: string): CardId => views.c1!.cards.find((c) => c.text === text)!.id;
  const grabToy = (conn: string, toy: ToyRef, at = now) => raw(conn, { type: 'grab', id: eid(), toy }, at);
  const grab = (conn: string, id: CardId, at = now) => grabToy(conn, { kind: 'card', id }, at);
  const throwFrom = (conn: string, t: Throw, at = now) => raw(conn, { type: 'throw', id: eid(), ...t }, at);
  const tick = (at = now) => core.tick(at);
  const setNow = (t: number) => (now = t);
  return { core, views, raw, send, card, grab, grabToy, throwFrom, tick, setNow, get now() { return now; } };
}

const reply = (step: Step, conn: string) => to(step.out, conn).find((m) => m.type === 'ack' || m.type === 'reject');
const acked = (step: Step, conn: string) => expect(reply(step, conn)?.type).toBe('ack');
const rejectedWith = (step: Step, conn: string, code: string) =>
  expect(reply(step, conn)).toMatchObject({ type: 'reject', reason: { code } });
const onlyFrame = (out: readonly Delivery[]): Toys => {
  const frames = out.filter((d) => d.msg.type === 'toys');
  expect(frames).toHaveLength(1);
  return frames[0]!.msg as Toys;
};
const held = (holder: string, card: CardId): WireCarry => ({ at: 'held', toy: { kind: 'card', id: card }, holder: idOf(holder) });

const lob = (): Throw => {
  const hand = handPoint(poseAt(STAND.x, STAND.z), 'card');
  return { from: { x: Math.round(hand.x * 100) / 100, y: Math.round(hand.y * 100) / 100, z: Math.round(hand.z * 100) / 100 }, v: { x: 3, y: 4, z: 0 } };
};

describe('grab arbitration', () => {
  test('two grabs of one card in the same tick: the first holds it, the second is turned away', () => {
    const room = clusterRoom();
    const id = room.card('ben one');
    acked(room.grab('c2', id), 'c2');
    rejectedWith(room.grab('c3', id), 'c3', 'toy-unavailable');
    const frame = onlyFrame(room.tick(room.now + 100));
    expect(frame).toEqual({ type: 'toys', extras: DEFAULT_EXTRAS, carried: [held('ben', id)] });
  });

  test('a player holding a card cannot grab a second', () => {
    const room = clusterRoom();
    acked(room.grab('c2', room.card('ben one')), 'c2');
    rejectedWith(room.grab('c2', room.card('cyd one')), 'c2', 'hands-full');
    expect(onlyFrame(room.tick(room.now + 100)).carried).toEqual([held('ben', room.card('ben one'))]);
  });

  test('a draft, an unknown, a projected and a held id get byte-identical rejections and no frame', () => {
    const room = clusterRoom();
    room.send('c3', { type: 'card/add', column: 'well', text: 'secret draft' });
    const draft = room.views.c3!.myCards.find((c) => c.ref.kind === 'draft')!.ref.id as unknown as CardId;
    room.send('c1', { type: 'crystal/place', card: room.card('cyd two') });
    acked(room.grab('c1', room.card('ben one')), 'c1');
    room.tick(room.now + 100);

    const reasons = [draft, 'zzzzzzzzzzzz' as CardId, room.card('cyd two'), room.card('ben one')].map((id) => {
      const step = room.grab('c2', id);
      const r = reply(step, 'c2')!;
      expect(r.type).toBe('reject');
      expect(step.out).toHaveLength(1);
      return JSON.stringify({ ...r, id: undefined });
    });
    expect(new Set(reasons).size).toBe(1);
    expect(toysIn(room.tick(room.now + 200))).toEqual([]);
  });

  test('grabbing what you already hold is acknowledged and changes nothing', () => {
    const room = clusterRoom();
    const id = room.card('ben one');
    acked(room.grab('c2', id), 'c2');
    room.tick(room.now + 100);
    acked(room.grab('c2', id), 'c2');
    expect(toysIn(room.tick(room.now + 200))).toEqual([]);
  });
});

describe('the crystal', () => {
  test("the holder's crystal/place frees the hand and the view projects the card", () => {
    const room = clusterRoom();
    const id = room.card('ben one');
    room.grab('c2', id);
    room.tick(room.now + 100);
    const step = room.send('c2', { type: 'crystal/place', card: id });
    acked(step, 'c2');
    for (const c of CONNS) expect(room.views[c]!.crystal).toBe(id);
    expect(onlyFrame(room.tick(room.now + 200)).carried).toEqual([]);
  });

  test("another player's crystal/place frees the hand too", () => {
    const room = clusterRoom();
    const id = room.card('ben one');
    room.grab('c2', id);
    room.tick(room.now + 100);
    acked(room.send('c3', { type: 'crystal/place', card: id }), 'c3');
    expect(room.views.c2!.crystal).toBe(id);
    expect(onlyFrame(room.tick(room.now + 200)).carried).toEqual([]);
  });
});

describe('throws', () => {
  test('a throw over land lands where land() says, grabbable only while it lies there', () => {
    const room = clusterRoom();
    const id = room.card('ben one');
    room.grab('c2', id);
    const t = lob();
    const expected = land(t, island);
    expect(expected.wet).toBe(false);
    acked(room.throwFrom('c2', t), 'c2');
    const frame = onlyFrame(room.tick(room.now + 50));
    expect(frame.carried).toHaveLength(1);
    expect(frame.carried[0]).toMatchObject({ at: 'thrown', from: t.from, v: t.v, land: expected.at, flightMs: expected.ms, wet: false, elapsed: 50 });

    rejectedWith(room.grab('c3', id, room.now + expected.ms - 10), 'c3', 'toy-unavailable');
    acked(room.grab('c3', id, room.now + expected.ms + 10), 'c3');
  });

  test('a card that lingers out its time is gone, and grabbing it again is the same as grabbing it home', () => {
    const room = clusterRoom();
    const id = room.card('ben one');
    room.grab('c2', id);
    const t = lob();
    room.throwFrom('c2', t);
    room.tick(room.now + 50);
    const after = room.now + land(t, island).ms + KINDS.card.lingerMs + 10;
    expect(toysIn(room.tick(after))).toEqual([]);
    acked(room.grab('c3', id, after), 'c3');
  });

  test('a throw to sea goes home at landing', () => {
    const room = clusterRoom();
    const edge = poseAt(0, 84);
    room.raw('c2', { type: 'pos', moving: false, ...edge, ry: 0 }, room.now + 200);
    room.setNow(room.now + 200);
    const id = room.card('ben one');
    room.grab('c2', id);
    const hand = handPoint({ ...edge, ry: 0 }, 'card');
    const t: Throw = { from: { x: 0, y: Math.round(hand.y * 100) / 100, z: Math.round(hand.z * 100) / 100 }, v: { x: 0, y: 6, z: 18 } };
    const expected = land(t, island);
    expect(expected.wet).toBe(true);
    acked(room.throwFrom('c2', t), 'c2');
    expect(onlyFrame(room.tick(room.now + 50)).carried[0]).toMatchObject({ at: 'thrown', wet: true });
    acked(room.grab('c3', id, room.now + expected.ms + 1), 'c3');
  });

  test('the thrower disconnecting mid-flight leaves the landing unchanged', () => {
    const room = clusterRoom();
    const id = room.card('ben one');
    room.grab('c2', id);
    const t = lob();
    room.throwFrom('c2', t);
    const before = onlyFrame(room.tick(room.now + 50)).carried[0]!;
    room.core.disconnect('c2', room.now + 60);
    expect(toysIn(room.tick(room.now + 100))).toEqual([]);
    const late = room.core.receive('c4', joinFrame('dee', 'Dee', 3), room.now + 120);
    const after = toysIn(late.out)[0]!.carried[0]!;
    expect(after).toEqual({ ...before, elapsed: 120 });
  });

  test('bad throws are rejected and the card stays held', () => {
    const room = clusterRoom();
    const id = room.card('ben one');
    room.grab('c2', id);
    room.tick(room.now + 100);
    const t = lob();
    const fast = THROW_SPEED_MAX + 1;
    rejectedWith(room.throwFrom('c2', { from: t.from, v: { x: fast, y: 0, z: 0 } }), 'c2', 'bad-throw');
    rejectedWith(room.throwFrom('c2', { from: { ...t.from, x: t.from.x + 10 }, v: t.v }), 'c2', 'bad-throw');
    rejectedWith(room.throwFrom('c3', t), 'c3', 'not-holding');
    expect(toysIn(room.tick(room.now + 200))).toEqual([]);

    const fresh = clusterRoom(openRoom({ random: () => 0.5 }));
    fresh.core.receive('c4', joinFrame('dee', 'Dee', 3), fresh.now);
    fresh.grab('c4', fresh.card('ben one'));
    rejectedWith(fresh.throwFrom('c4', t), 'c4', 'bad-throw');
    expect(onlyFrame(fresh.tick(fresh.now + 100)).carried).toEqual([held('dee', fresh.card('ben one'))]);
  });
});

describe('convergence', () => {
  const holding = () => {
    const room = clusterRoom();
    const id = room.card('cyd one');
    room.grab('c2', id);
    expect(onlyFrame(room.tick(room.now + 100)).carried).toEqual([held('ben', id)]);
    return { room, id };
  };

  test("the holder's disconnect sends the card home", () => {
    const { room } = holding();
    room.core.disconnect('c2', room.now + 150);
    expect(onlyFrame(room.tick(room.now + 200)).carried).toEqual([]);
  });

  test("the holder's removal sends the card home", () => {
    const { room } = holding();
    acked(room.send('c1', { type: 'player/remove', player: idOf('ben') }), 'c1');
    expect(onlyFrame(room.tick(room.now + 200)).carried).toEqual([]);
  });

  test("the holder's same-token replacement sends the card home", () => {
    const { room } = holding();
    room.core.receive('c9', joinFrame('ben', 'Ben', 1), room.now + 150);
    expect(onlyFrame(room.tick(room.now + 200)).carried).toEqual([]);
  });

  test('the author deleting a held card ends the carry', () => {
    const { room, id } = holding();
    acked(room.send('c1', { type: 'authors/reveal' }), 'c1');
    acked(room.send('c3', { type: 'card/delete', card: { kind: 'revealed', id } }), 'c3');
    expect(onlyFrame(room.tick(room.now + 200)).carried).toEqual([]);
  });
});

describe('the extras switch', () => {
  const extras = (patch: Partial<Extras>) => ({ type: 'extras', id: eid(), extras: patch }) as const;

  test('a non-facilitator is rejected', () => {
    const room = clusterRoom();
    rejectedWith(room.raw('c2', extras({ grab: false })), 'c2', 'not-facilitator');
    expect(toysIn(room.tick(room.now + 100))).toEqual([]);
  });

  test('a patch that changes nothing acks without a save', () => {
    const room = clusterRoom();
    const same = room.raw('c1', extras({ grab: true, throwPlayers: false }));
    acked(same, 'c1');
    expect(same.persist.kind).toBe('none');
    expect(toysIn(same.out)).toEqual([]);
  });

  test('grab off clears every carry, refuses grabs, and survives a reload from the saved record', () => {
    const room = clusterRoom();
    room.grab('c2', room.card('ben one'));
    room.grab('c3', room.card('cyd one'));
    room.throwFrom('c3', lob());
    room.tick(room.now + 50);
    const off = room.raw('c1', extras({ grab: false }));
    acked(off, 'c1');
    const OFF = { ...DEFAULT_EXTRAS, grab: false };
    expect(onlyFrame(off.out)).toEqual({ type: 'toys', extras: OFF, carried: [] });
    rejectedWith(room.grab('c2', room.card('ben two')), 'c2', 'toys-off');

    expect(off.persist.kind).toBe('save');
    const saved = (off.persist as Extract<Step['persist'], { kind: 'save' }>).record;
    expect(JSON.parse(saved).extras).toEqual({ grab: false });
    const restarted = new RoomCore({ roomId: ROOM, ttlMs: DAY });
    restarted.load(saved, room.now + 500);
    const again = clusterRoomAfterReload(restarted, room.now + 600);
    expect(toysIn(again.join)[0]).toEqual({ type: 'toys', extras: OFF, carried: [] });
    rejectedWith(again.grab, 'c2', 'toys-off');
  });

  test('switching extras that hold no toy saves, and grabs carry on', () => {
    const room = clusterRoom();
    room.grab('c2', room.card('ben one'));
    const off = room.raw('c1', extras({ emotes: false, celebrations: false }));
    acked(off, 'c1');
    expect(onlyFrame(off.out)).toEqual({ type: 'toys', extras: { ...DEFAULT_EXTRAS, emotes: false, celebrations: false }, carried: [held('ben', room.card('ben one'))] });
    expect(JSON.parse((off.persist as Extract<Step['persist'], { kind: 'save' }>).record).extras).toEqual({ emotes: false, celebrations: false });
  });

  test('back to the defaults allows grabs, and the record drops the extras', () => {
    const room = clusterRoom();
    room.raw('c1', extras({ grab: false }));
    const on = room.raw('c1', extras({ grab: true }));
    acked(on, 'c1');
    expect(JSON.parse((on.persist as Extract<Step['persist'], { kind: 'save' }>).record)).not.toHaveProperty('extras');
    acked(room.grab('c2', room.card('ben one')), 'c2');
  });
});

describe('the ball and the planes', () => {
  const BALL: ToyRef = { kind: 'ball', id: 'ball' };
  const P0: ToyRef = { kind: 'plane', id: 'p0' };
  const P1: ToyRef = { kind: 'plane', id: 'p1' };
  const heldToy = (holder: string, toy: ToyRef): WireCarry => ({ at: 'held', toy, holder: idOf(holder) });
  const extras = (patch: Partial<Extras>) => ({ type: 'extras', id: eid(), extras: patch }) as const;
  const seaThrow = (room: ReturnType<typeof clusterRoom>, conn: string): Throw => {
    const edge = { ...poseAt(0, 84), ry: 0 };
    room.raw(conn, { type: 'pos', moving: false, ...edge }, room.now + 200);
    room.setNow(room.now + 200);
    const hand = handPoint(edge, 'ball');
    return { from: { x: 0, y: Math.round(hand.y * 100) / 100, z: Math.round(hand.z * 100) / 100 }, v: { x: 0, y: 6, z: 18 } };
  };
  /** What a client that gets this frame at its own clock's 0 draws. */
  const seen = (frame: Toys, toy: ToyRef) => {
    const msg = parseServerMessage(encode(frame)) as Toys;
    const carry = msg.carried.find((c) => c.toy.kind === toy.kind && c.toy.id === toy.id);
    return carry && spotAt(toCarry(carry, 0), 0);
  };

  test.each([['ball', BALL], ['plane', P0]] as const)('a %s is grabbed, carried and thrown, and the first grab wins', (_kind, toy) => {
    const room = clusterRoom();
    acked(room.grabToy('c2', toy), 'c2');
    rejectedWith(room.grabToy('c3', toy), 'c3', 'toy-unavailable');
    expect(onlyFrame(room.tick(room.now + 50)).carried).toEqual([heldToy('ben', toy)]);
    const t = lob();
    const expected = land(t, island);
    acked(room.throwFrom('c2', t), 'c2');
    expect(onlyFrame(room.tick(room.now + 100)).carried).toEqual([
      { at: 'thrown', toy, from: t.from, v: t.v, land: expected.at, flightMs: expected.ms, wet: false, elapsed: 100 },
    ]);
    rejectedWith(room.grabToy('c3', toy, room.now + expected.ms - 10), 'c3', 'toy-unavailable');
    acked(room.grabToy('c3', toy, room.now + expected.ms + 10), 'c3');
  });

  test.each([['ball', BALL], ['plane', P0]] as const)('a %s thrown too fast or from too far is refused and stays held', (_kind, toy) => {
    const room = clusterRoom();
    room.grabToy('c2', toy);
    room.tick(room.now + 50);
    const t = lob();
    rejectedWith(room.throwFrom('c2', { from: t.from, v: { x: THROW_SPEED_MAX + 1, y: 0, z: 0 } }), 'c2', 'bad-throw');
    rejectedWith(room.throwFrom('c2', { from: { ...t.from, x: t.from.x + 10 }, v: t.v }), 'c2', 'bad-throw');
    rejectedWith(room.grab('c2', room.card('ben one')), 'c2', 'hands-full');
  });

  test.each([['ball', BALL], ['plane', P0]] as const)('a %s thrown into the sea is home again at its landing', (_kind, toy) => {
    const room = clusterRoom();
    room.grabToy('c2', toy);
    const t = seaThrow(room, 'c2');
    acked(room.throwFrom('c2', t), 'c2');
    const { ms, wet } = land(t, island);
    expect(wet).toBe(true);
    const late = room.core.receive('c4', joinFrame('dee', 'Dee', 3), room.now + ms + 1);
    expect(toysIn(late.out)[0]!.carried).toEqual([]);
    acked(room.grabToy('c3', toy, room.now + ms + 2), 'c3');
  });

  test('one toy per player across kinds, two planes for two players', () => {
    const room = clusterRoom();
    acked(room.grabToy('c2', P0), 'c2');
    rejectedWith(room.grabToy('c2', P1), 'c2', 'hands-full');
    rejectedWith(room.grabToy('c2', BALL), 'c2', 'hands-full');
    acked(room.grabToy('c3', P1), 'c3');
    acked(room.grab('c1', room.card('ben one')), 'c1');
    rejectedWith(room.grabToy('c1', BALL), 'c1', 'hands-full');
  });

  test('a landed plane goes home after its linger, a landed ball lies there for a player who joins ten minutes later', () => {
    const room = clusterRoom();
    room.grabToy('c2', BALL);
    room.grabToy('c3', P0);
    const t = lob();
    room.throwFrom('c2', t);
    room.throwFrom('c3', t);
    const { at, ms } = land(t, island);
    const lying = { at: 'ground', point: { x: Math.round(at.x * 100) / 100, y: Math.round(at.y * 100) / 100, z: Math.round(at.z * 100) / 100 } };
    const soon = toysIn(room.core.receive('c4', joinFrame('dee', 'Dee', 3), room.now + ms + 500).out)[0]!;
    expect(seen(soon, BALL)).toEqual(lying);
    expect(seen(soon, P0)).toEqual(lying);
    const late = toysIn(room.core.receive('c5', joinFrame('eve', 'Eve', 4), room.now + 600_000).out)[0]!;
    expect(seen(late, BALL)).toEqual(lying);
    expect(seen(late, P0)).toBeUndefined();
    acked(room.grabToy('c3', BALL, room.now + 600_001), 'c3');
  });

  test('a ball left lying goes home when the retro moves to another stop, and not before', () => {
    const room = clusterRoom();
    room.grabToy('c2', BALL);
    room.throwFrom('c2', lob());
    room.send('c3', { type: 'card/add', column: 'well', text: 'cyd three' });
    expect(onlyFrame(room.tick(room.now + 50)).carried).toMatchObject([{ at: 'thrown', toy: BALL }]);
    acked(room.send('c1', { type: 'phase/advance' }), 'c1');
    expect(onlyFrame(room.tick(room.now + 100)).carried).toEqual([]);
  });

  test('a held ball stays in hand when the retro moves to another stop', () => {
    const room = clusterRoom();
    room.grabToy('c2', BALL);
    room.throwFrom('c2', lob());
    room.setNow(10_000);
    acked(room.grabToy('c3', BALL), 'c3');
    acked(room.send('c1', { type: 'phase/advance' }), 'c1');
    expect(onlyFrame(room.tick(room.now + 100)).carried).toEqual([heldToy('cyd', BALL)]);
  });

  test('throwables off sends the ball and planes home and leaves cards, grab off the other way round', () => {
    const room = clusterRoom();
    const id = room.card('ben one');
    room.grab('c1', id);
    room.grabToy('c2', BALL);
    room.grabToy('c3', P0);
    room.throwFrom('c3', lob());
    const off = room.raw('c1', extras({ throwables: false }));
    acked(off, 'c1');
    expect(onlyFrame(off.out)).toEqual({ type: 'toys', extras: { ...DEFAULT_EXTRAS, throwables: false }, carried: [held('ana', id)] });
    rejectedWith(room.grabToy('c2', BALL), 'c2', 'toys-off');
    rejectedWith(room.grabToy('c2', P1), 'c2', 'toys-off');

    room.raw('c1', extras({ throwables: true }));
    acked(room.grabToy('c2', BALL), 'c2');
    const grabOff = room.raw('c1', extras({ grab: false }));
    expect(onlyFrame(grabOff.out).carried).toEqual([heldToy('ben', BALL)]);
    rejectedWith(room.grab('c1', id), 'c1', 'toys-off');
    acked(room.grabToy('c1', P1), 'c1');
  });

  test('an id the room does not know is refused, and nothing moves', () => {
    const room = clusterRoom();
    for (const toy of [{ kind: 'plane', id: 'p16' }, { kind: 'plane', id: 'p01' }, { kind: 'plane', id: idOf('ben') }, { kind: 'ball', id: 'p0' }]) {
      const step = room.raw('c2', { type: 'grab', id: eid(), toy } as unknown as Parameters<typeof encode>[0]);
      expect(reply(step, 'c2')?.type).not.toBe('ack');
    }
    expect(toysIn(room.tick(room.now + 100))).toEqual([]);
  });

  test('what a client adds to a grab or a throw never reaches another player', () => {
    const room = clusterRoom();
    const extra = { author: idOf('ben'), text: 'hello', colour: '#ffffff' };
    const wire: string[] = [];
    const sent = (step: Step) => wire.push(...step.out.filter((d) => d.msg.type === 'toys').map((d) => encode(d.msg)));
    sent(room.raw('c2', { type: 'grab', id: eid(), toy: { ...P0, ...extra }, ...extra } as unknown as Parameters<typeof encode>[0]));
    wire.push(encode(onlyFrame(room.tick(room.now + 50))));
    sent(room.core.receive('c2', JSON.stringify({ type: 'throw', id: eid(), ...lob(), ...extra }), room.now + 60));
    wire.push(encode(onlyFrame(room.tick(room.now + 100))));
    const entries = wire.map((w) => JSON.parse(w).carried[0]);
    expect(entries.map((c) => Object.keys(c).sort())).toEqual([
      ['at', 'holder', 'toy'],
      ['at', 'elapsed', 'flightMs', 'from', 'land', 'toy', 'v', 'wet'],
    ]);
    for (const c of entries) expect(c.toy).toEqual(P0);
  });
});

function clusterRoomAfterReload(core: RoomCore, at: number) {
  const join = core.receive('c2', joinFrame('ben', 'Ben', 1), at).out;
  const view = join.map((d) => d.msg).find((m) => m.type === 'view');
  const id = view && view.type === 'view' ? view.view.cards[0]!.id : ('zzzzzzzzzzzz' as CardId);
  const grab = core.receive('c2', encode({ type: 'grab', id: eid(), toy: { kind: 'card', id } }), at);
  return { join, grab };
}

describe('frames', () => {
  test('a late joiner gets the full state, a mid-flight throw included, in its join step', () => {
    const room = clusterRoom();
    room.grab('c2', room.card('ben one'));
    room.grab('c3', room.card('cyd one'));
    const t = lob();
    room.throwFrom('c3', t);
    const step = room.core.receive('c4', joinFrame('dee', 'Dee', 3), room.now + 300);
    const frames = step.out.filter((d) => d.msg.type === 'toys');
    expect(frames).toHaveLength(1);
    expect(frames[0]!.to).toEqual(['c4']);
    const { carried } = frames[0]!.msg as Toys;
    const ids = carried.map((c) => c.toy.id);
    expect(ids).toEqual([...ids].sort());
    expect(carried).toContainEqual(held('ben', room.card('ben one')));
    expect(carried).toContainEqual(expect.objectContaining({ at: 'thrown', toy: { kind: 'card', id: room.card('cyd one') }, elapsed: 300 }));
  });

  test('entries are sorted by toy id whatever the grab order', () => {
    for (const order of [['ben one', 'cyd one'], ['cyd one', 'ben one']]) {
      const room = clusterRoom();
      room.grab('c2', room.card(order[0]!));
      room.grab('c3', room.card(order[1]!));
      const ids = onlyFrame(room.tick(room.now + 100)).carried.map((c) => c.toy.id);
      expect(ids).toHaveLength(2);
      expect(ids).toEqual([...ids].sort());
    }
  });

  test('several toy operations in one tick produce one frame to every connection', () => {
    const room = clusterRoom();
    room.grab('c2', room.card('ben one'));
    room.grab('c3', room.card('cyd one'));
    room.raw('c2', { type: 'drop', id: eid() });
    room.throwFrom('c3', lob());
    const out = room.tick(room.now + 100);
    const frames = out.filter((d) => d.msg.type === 'toys');
    expect(frames).toHaveLength(1);
    expect([...frames[0]!.to].sort()).toEqual(CONNS);
    expect((frames[0]!.msg as Toys).carried.map((c) => c.at)).toEqual(['thrown']);
    expect(toysIn(room.tick(room.now + 200))).toEqual([]);
  });

  test('no toys frame is sent while nobody touches a toy', () => {
    const room = clusterRoom();
    const out: Delivery[] = [];
    for (let i = 1; i <= 20; i++) {
      const at = room.now + i * 100;
      room.raw('c2', { type: 'pos', moving: true, ...poseAt(STAND.x + i * 0.2, STAND.z) }, at);
      if (i === 5) out.push(...room.send('c3', { type: 'card/add', column: 'well', text: 'later' }).out);
      if (i === 10) out.push(...room.send('c1', { type: 'crystal/place', card: room.card('ben two') }).out);
      out.push(...room.tick(at));
    }
    expect(out.some((d) => d.msg.type === 'snapshot')).toBe(true);
    expect(toysIn(out)).toEqual([]);
  });

  test('no toys frame names an author or carries card text', () => {
    const room = clusterRoom();
    const out: Delivery[] = [];
    out.push(...room.grab('c2', room.card('cyd one')).out, ...room.tick(room.now + 100));
    out.push(...room.grab('c3', room.card('ben one')).out);
    out.push(...room.throwFrom('c3', lob()).out, ...room.tick(room.now + 200));
    out.push(...room.core.receive('c4', joinFrame('dee', 'Dee', 3), room.now + 250).out);
    const frames = out.filter((d) => d.msg.type === 'toys').map((d) => encode(d.msg));
    expect(frames.length).toBeGreaterThanOrEqual(3);
    for (const f of frames) {
      expect(f).not.toContain('"author"');
      for (const text of ['ben one', 'ben two', 'cyd one', 'cyd two']) expect(f).not.toContain(text);
    }
  });
});
