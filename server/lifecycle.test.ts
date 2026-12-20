import { describe, expect, test } from 'vitest';
import { encode, encodeCreateRequest, PALETTE, parseServerMessage, roomIdOf, type EventId, type FacToken, type ServerMessage } from '../src/net/protocol';
import type { PlayerView } from '../src/retro/project';
import type { PlayerEvent } from '../src/retro/types';
import { PHASE_STOP, STOPS } from '../src/world/ground/stops';
import { DEFAULT_ROOM_TTL_MS, playerIdOf, roomIdOfSync, roomTtl, RoomCore, type Delivery, type Step } from './core';
import { decodeRecord } from './record';
import { DAY, FAC, idOf, joinFrame, openRoom, otherFac, ROOM, tokenOf } from './roomkit';

const TTL = 60_000;
let eventCount = 0;
const eid = (): EventId => `00000000-0000-4000-8000-${String(++eventCount).padStart(12, '0')}` as EventId;
const ev = (event: PlayerEvent) => encode({ type: 'event', id: eid(), event });
const claim = () => encode({ type: 'claim', id: eid(), facToken: FAC });

const msgsTo = (step: Step, conn: string): ServerMessage[] => step.out.filter((d) => d.to.includes(conn)).map((d) => d.msg);
const lastView = (step: Step, conn: string): PlayerView | undefined => {
  const m = msgsTo(step, conn).filter((x) => x.type === 'view').at(-1);
  return m?.type === 'view' ? m.view : undefined;
};
const savedRecord = (step: Step) => {
  if (step.persist.kind !== 'save') throw new Error(`expected a save, got ${step.persist.kind}`);
  return step.persist.record;
};

function gathering(ttlMs = DAY) {
  const core = openRoom({ ttlMs, ids: counter(), random: () => 0.5 });
  core.receive('c1', joinFrame('ana', 'Ana', 0), 1);
  core.receive('c2', joinFrame('ben', 'Ben', 1), 1);
  core.receive('c1', claim(), 1);
  core.receive('c1', ev({ type: 'phase/advance' }), 2);
  core.receive('c1', ev({ type: 'phase/advance' }), 2);
  return core;
}

function counter(): () => string {
  let n = 0;
  return () => `x${++n}`.padStart(12, '0');
}

describe('identity', () => {
  test('client and server derive the same room ID from a facilitator token', async () => {
    for (const seed of ['a', 'b', 'c', 'd']) {
      const fac = otherFac(seed);
      expect(await roomIdOf(fac)).toBe(roomIdOfSync(fac));
    }
    expect(await roomIdOf(FAC)).toBe(ROOM);
  });

  test('a player ID depends on the room and the token, and is 12 base64url characters', () => {
    const other = roomIdOfSync(otherFac('x'));
    expect(playerIdOf(ROOM, tokenOf('ana'))).toMatch(/^[A-Za-z0-9_-]{12}$/);
    expect(playerIdOf(ROOM, tokenOf('ana'))).toBe(playerIdOf(ROOM, tokenOf('ana')));
    expect(playerIdOf(ROOM, tokenOf('ana'))).not.toBe(playerIdOf(ROOM, tokenOf('ben')));
    expect(playerIdOf(ROOM, tokenOf('ana'))).not.toBe(playerIdOf(other, tokenOf('ana')));
  });

  test('a claim is accepted only for the token that derives the room ID, with nothing stored', () => {
    const core = openRoom();
    core.receive('c1', joinFrame('ana', 'Ana', 0), 1);
    const wrong = core.receive('c1', encode({ type: 'claim', id: eid(), facToken: otherFac('x') }), 1);
    expect(msgsTo(wrong, 'c1')).toEqual([expect.objectContaining({ type: 'reject', reason: { code: 'not-facilitator' } })]);
    expect(wrong.persist).toEqual({ kind: 'none' });
    const right = core.receive('c1', claim(), 2);
    expect(lastView(right, 'c1')!.you.isFacilitator).toBe(true);
    expect(savedRecord(right)).not.toContain(FAC);
  });
});

describe('create', () => {
  test('answers 201 then 200 for the right token, 403 for a foreign one, 400 for junk', () => {
    const core = new RoomCore({ roomId: ROOM, ttlMs: TTL });
    expect(core.create(encodeCreateRequest(otherFac('x')), 0)).toEqual({ status: 403, step: { persist: { kind: 'none' }, out: [] } });
    expect(core.create('{"facToken":1}', 0).status).toBe(400);
    const first = core.create(encodeCreateRequest(FAC), 1000);
    expect(first.status).toBe(201);
    expect(first.step.persist).toMatchObject({ kind: 'save', alarmAt: 1000 + TTL });
    expect(decodeRecord(savedRecord(first.step)).createdAt).toBe(1000);
    expect(core.create(encodeCreateRequest(FAC), 2000)).toEqual({ status: 200, step: { persist: { kind: 'none' }, out: [] } });
    expect(core.create(encodeCreateRequest(otherFac('x')), 3000).status).toBe(403);
  });

  test('a room that was never created refuses every join as room-closed', () => {
    const core = new RoomCore({ roomId: ROOM, ttlMs: TTL });
    expect(core.receive('c1', joinFrame('ana', 'Ana'), 0)).toEqual({
      persist: { kind: 'none' },
      out: [{ to: ['c1'], msg: { type: 'refused', reason: 'room-closed' }, close: true }],
    });
  });
});

describe('refresh mid-gather (verify 1)', () => {
  test('the same token on a new socket returns the same player with their cards, and the count does not change', () => {
    const core = gathering();
    // Ben's draft does not change Ana's stepped count, so Ana's last view comes from her own draft.
    const before = lastView(core.receive('c1', ev({ type: 'card/add', column: 'well', text: 'Pairing helped' }), 3), 'c1')!;
    core.receive('c2', ev({ type: 'card/add', column: 'ask', text: 'Who owns staging?' }), 3);
    const again = core.receive('c3', joinFrame('ben', 'Somebody else', 5), 4);
    expect(again.out[0]).toEqual({ to: ['c2'], msg: { type: 'refused', reason: 'replaced' }, close: true });
    const welcome = msgsTo(again, 'c3').find((m) => m.type === 'welcome');
    expect(welcome).toEqual({
      type: 'welcome',
      you: idOf('ben'),
      players: [
        { id: idOf('ana'), name: 'Ana', colour: PALETTE[0] },
        { id: idOf('ben'), name: 'Ben', colour: PALETTE[1] },
      ],
      spawn: { x: STOPS[PHASE_STOP.gather].x, z: STOPS[PHASE_STOP.gather].z },
    });
    expect(msgsTo(again, 'c1').some((m) => m.type === 'joined')).toBe(false);
    const ben = lastView(again, 'c3')!;
    expect(ben.myCards.map((c) => c.text)).toEqual(['Who owns staging?']);
    expect(core.disconnect('c2', 5)).toEqual({ persist: { kind: 'none' }, out: [] });
    const after = lastView(core.receive('c1', ev({ type: 'timer/set', durationMs: 60_000 }), 6), 'c1')!;
    expect(after.players).toEqual(before.players);
    expect(after.players).toHaveLength(2);
  });

  test('a returning token whose colour is now taken is admitted with its own colour', () => {
    const core = gathering();
    core.disconnect('c2', 3);
    const back = core.receive('c9', joinFrame('ben', 'Ben', 0), 4);
    expect(msgsTo(back, 'c9')[0]).toMatchObject({ type: 'welcome', you: idOf('ben') });
    expect(lastView(back, 'c9')!.players.find((p) => p.id === idOf('ben'))).toMatchObject({ colour: PALETTE[1], present: true });
  });

  test('a removed token stays removed', () => {
    const core = gathering();
    core.receive('c1', ev({ type: 'player/remove', player: idOf('ben') }), 3);
    expect(core.receive('c9', joinFrame('ben', 'Ben', 9), 4).out).toEqual([
      { to: ['c9'], msg: { type: 'refused', reason: 'removed' }, close: true },
    ]);
  });
});

describe('persistence and restart (verify 2)', () => {
  test('accepted events save with the alarm; rejected events, positions and duplicates write nothing', () => {
    const core = gathering();
    const accepted = core.receive('c2', ev({ type: 'card/add', column: 'well', text: 'x' }), 3);
    expect(accepted.persist).toMatchObject({ kind: 'save', alarmAt: DAY });
    expect(core.receive('c2', ev({ type: 'phase/advance' }), 3).persist).toEqual({ kind: 'none' });
    expect(core.receive('c2', encode({ type: 'pos', x: 1, y: 0, z: 1, ry: 0, moving: true }), 3).persist).toEqual({ kind: 'none' });
    const id = eid();
    const frame = encode({ type: 'event', id, event: { type: 'card/add', column: 'well', text: 'y' } });
    expect(core.receive('c2', frame, 4).persist.kind).toBe('save');
    expect(core.receive('c2', frame, 4).persist).toEqual({ kind: 'none' });
  });

  test('a restart restores the retro, marks everyone away, and every player rejoins as themselves', () => {
    const core = gathering();
    const step = core.receive('c2', ev({ type: 'card/add', column: 'well', text: 'Pairing helped' }), 3);
    const stored = savedRecord(step);

    const restarted = new RoomCore({ roomId: ROOM, ttlMs: DAY });
    const loaded = restarted.load(stored, 10);
    expect(loaded.out).toEqual([]);
    expect(loaded.persist).toMatchObject({ kind: 'save', alarmAt: DAY });
    const record = decodeRecord(savedRecord(loaded));
    expect(record.createdAt).toBe(0);
    expect(record.retro.players.map((p) => p.status)).toEqual(['away', 'away']);
    expect(record.retro.phase).toBe('gather');

    const ben = lastView(restarted.receive('c7', joinFrame('ben', 'Ben', 1), 11), 'c7')!;
    expect(ben.you.id).toBe(idOf('ben'));
    expect(ben.myCards.map((c) => c.text)).toEqual(['Pairing helped']);
    expect(ben.players.map((p) => [p.id, p.present])).toEqual([
      [idOf('ana'), false],
      [idOf('ben'), true],
    ]);
    const ana = lastView(restarted.receive('c8', joinFrame('ana', 'Ana', 0), 12), 'c8')!;
    expect(ana.you.isFacilitator).toBe(true);
  });

  test('loading the same record twice converges on the same record', () => {
    const stored = savedRecord(gathering().receive('c2', ev({ type: 'card/add', column: 'well', text: 'x' }), 3));
    const once = savedRecord(new RoomCore({ roomId: ROOM, ttlMs: DAY }).load(stored, 10));
    const twice = savedRecord(new RoomCore({ roomId: ROOM, ttlMs: DAY }).load(once, 20));
    expect(twice).toBe(once);
  });

  test('a wake with no record wipes, and refuses joins', () => {
    const core = new RoomCore({ roomId: ROOM, ttlMs: DAY });
    expect(core.load(null, 0)).toEqual({ persist: { kind: 'wipe' }, out: [] });
    expect(core.receive('c1', joinFrame('ana', 'Ana'), 1).out[0]!.msg).toEqual({ type: 'refused', reason: 'room-closed' });
  });

  test('an unknown record version fails loudly', () => {
    expect(() => new RoomCore({ roomId: ROOM, ttlMs: DAY }).load('{"v":2,"createdAt":0,"retro":{"players":[]}}', 0)).toThrow(/version/);
  });
});

describe('expiry (verify 3)', () => {
  test('ROOM_TTL_MS is read as a positive safe integer, falling back to 24 hours', () => {
    expect(DEFAULT_ROOM_TTL_MS).toBe(DAY);
    expect(roomTtl('60000')).toBe(60_000);
    for (const raw of [undefined, '', '0', '-5', '1.5', 'soon', '1e400']) expect(roomTtl(raw), String(raw)).toBe(DAY);
  });

  test('an alarm before the TTL re-arms; at the TTL it wipes and closes everyone', () => {
    const core = gathering(TTL);
    expect(core.expire(TTL - 1)).toMatchObject({ persist: { kind: 'save', alarmAt: TTL }, out: [] });
    expect(core.occupied).toBe(true);
    expect(core.expire(TTL)).toEqual({
      persist: { kind: 'wipe' },
      out: [{ to: ['c1', 'c2'], msg: { type: 'refused', reason: 'room-closed' }, close: true }],
    });
    expect(core.occupied).toBe(false);
    expect(core.disconnect('c1', TTL + 1)).toEqual({ persist: { kind: 'none' }, out: [] });
    expect(core.receive('c3', joinFrame('cyd', 'Cyd', 2), TTL + 1).out[0]!.msg).toEqual({ type: 'refused', reason: 'room-closed' });
    expect(core.expire(TTL + 2)).toEqual({ persist: { kind: 'wipe' }, out: [] });
  });

  test('a record loaded at or after its TTL is wiped, not restored', () => {
    const stored = savedRecord(gathering(TTL).receive('c2', ev({ type: 'card/add', column: 'well', text: 'x' }), 3));
    expect(new RoomCore({ roomId: ROOM, ttlMs: TTL }).load(stored, TTL - 1).persist.kind).toBe('save');
    expect(new RoomCore({ roomId: ROOM, ttlMs: TTL }).load(stored, TTL)).toEqual({ persist: { kind: 'wipe' }, out: [] });
  });
});

describe('close (verify 4)', () => {
  test('an accepted room/close wipes, acks the closer, then closes every socket; later joins are refused', () => {
    const core = gathering();
    const id = eid();
    const closed = core.receive('c1', encode({ type: 'event', id, event: { type: 'room/close' } }), 5);
    expect(closed).toEqual({
      persist: { kind: 'wipe' },
      out: [
        { to: ['c1'], msg: { type: 'ack', id } },
        { to: ['c1', 'c2'], msg: { type: 'refused', reason: 'room-closed' }, close: true },
      ],
    });
    expect(core.receive('c3', joinFrame('ana', 'Ana', 0), 6).out).toEqual([
      { to: ['c3'], msg: { type: 'refused', reason: 'room-closed' }, close: true },
    ]);
    expect(core.create(encodeCreateRequest(otherFac('x')), 7).status).toBe(403);
  });

  test('a player cannot close the room', () => {
    const core = gathering();
    expect(core.receive('c2', ev({ type: 'room/close' }), 5).persist).toEqual({ kind: 'none' });
    expect(core.occupied).toBe(true);
  });
});

describe('admission limits (verify 5)', () => {
  test('sixteen distinct players are admitted and the seventeenth is refused room-full, whatever its colour', () => {
    const core = openRoom();
    for (let i = 0; i < 16; i++) {
      expect(msgsTo(core.receive(`c${i}`, joinFrame(`p${i}`, `P${i}`, i), 0), `c${i}`)[0]!.type).toBe('welcome');
    }
    for (const colour of [0, 15]) {
      expect(core.receive('late', joinFrame('late', 'Late', colour), 1).out).toEqual([
        { to: ['late'], msg: { type: 'refused', reason: 'room-full' }, close: true },
      ]);
    }
  });

  test('a new token with a taken colour is refused with exactly the free colours, in palette order', () => {
    const core = openRoom();
    const taken = [0, 4, 9];
    taken.forEach((c, i) => core.receive(`c${i}`, joinFrame(`p${i}`, `P${i}`, c), 0));
    const step = core.receive('c9', joinFrame('new', 'New', 4), 1);
    expect(step).toEqual({
      persist: { kind: 'none' },
      out: [{ to: ['c9'], msg: { type: 'refused', reason: 'colour-taken', free: PALETTE.filter((_, i) => !taken.includes(i)) }, close: true }],
    });
  });

  test('a removed player keeps their colour, so no newcomer can wear the plate on their cards (T36)', () => {
    const core = gathering();
    core.receive('c1', ev({ type: 'player/remove', player: idOf('ben') }), 3);
    expect(msgsTo(core.receive('c4', joinFrame('dee', 'Dee', 1), 4), 'c4')).toEqual([
      { type: 'refused', reason: 'colour-taken', free: PALETTE.filter((_, i) => i !== 0 && i !== 1) },
    ]);
  });

  test('with every colour held and one holder removed, a newcomer is refused room-full, which the client can read', () => {
    const core = gathering();
    for (let i = 2; i < 16; i++) core.receive(`c${i + 1}`, joinFrame(`p${i}`, `P${i}`, i), 2);
    core.receive('c1', ev({ type: 'player/remove', player: idOf('ben') }), 3);
    for (const colour of [1, 5]) {
      const refusal = { type: 'refused', reason: 'room-full' } as const;
      expect(core.receive('late', joinFrame('late', 'Late', colour), 4).out).toEqual([{ to: ['late'], msg: refusal, close: true }]);
      expect(parseServerMessage(encode(refusal))).toEqual(refusal);
    }
  });
});

describe('frames', () => {
  test('no frame carries a player token or the facilitator token', () => {
    const core = gathering();
    const steps = [
      core.receive('c3', joinFrame('ben', 'Ben', 1), 3),
      core.receive('c4', joinFrame('cyd', 'Cyd', 0), 3),
      core.receive('c1', ev({ type: 'card/add', column: 'well', text: 'x' }), 3),
    ];
    const frames = steps.flatMap((s) => s.out).map((d: Delivery) => encode(d.msg)).join('\n');
    for (const secret of [tokenOf('ana'), tokenOf('ben'), tokenOf('cyd'), FAC as FacToken]) expect(frames).not.toContain(secret);
  });
});

describe('stored records', () => {
  test('a record written before the crystal existed loads with an empty crystal', () => {
    const core = gathering();
    const saved = JSON.parse(savedRecord(core.receive('c1', ev({ type: 'card/add', column: 'well', text: 'x' }), 3)));
    delete saved.retro.crystal;
    const record = decodeRecord(JSON.stringify(saved));
    expect(record.retro.crystal).toBeNull();
    expect(record.retro.drafts.map((d) => d.text)).toEqual(['x']);
  });
});

describe('records saved before the finish field', () => {
  test('decode as not finished, so projecting them does not throw', () => {
    const raw = JSON.stringify({ v: 1, createdAt: 1, retro: { players: [], phase: 'actions' } });
    expect(decodeRecord(raw).retro.finish).toBeNull();
  });
});
