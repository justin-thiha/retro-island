import { describe, expect, test } from 'vitest';
import { encode, newEventId } from '../src/net/protocol';
import type { PlayerEvent } from '../src/retro/types';
import { STOPS } from '../src/world/ground/stops';
import { POS_MIN_GAP_MS, RoomCore, type Delivery, type Step } from './core';
import { DAY, FAC, idOf, joinFrame, joinFrameAt, openRoom, ROOM } from './roomkit';

const PEOPLE: Record<string, [string, number]> = { Ana: ['ana', 0], Ben: ['ben', 1], Cyd: ['cyd', 2] };
const join = (name: string) => {
  const [who, colour] = PEOPLE[name] ?? PEOPLE.Ana!;
  return joinFrame(who, name, colour);
};
const pos = (x: number, moving = true) => encode({ type: 'pos', x, y: 0.8, z: 3, ry: 0, moving });
const A = idOf('ana');
const B = idOf('ben');
const spawn = { x: STOPS.fire.x, z: STOPS.fire.z };

function room() {
  const core = openRoom();
  return {
    receive: (conn: string, raw: unknown, now: number) => [...core.receive(conn, raw, now).out],
    disconnect: (conn: string, now: number) => [...core.disconnect(conn, now).out],
    tick: (now: number) => core.tick(now),
    get occupied() {
      return core.occupied;
    },
  };
}

const roster = (out: Delivery[]) => out.filter((d) => d.msg.type !== 'view' && d.msg.type !== 'toys');

describe('join and leave', () => {
  test('the first joiner is welcomed alone', () => {
    expect(roster(room().receive('c1', join('Ana'), 0))).toEqual([
      { to: ['c1'], msg: { type: 'welcome', you: A, players: [{ id: A, name: 'Ana', colour: '#F9E08B' }], spawn } },
    ]);
  });

  test('a second joiner gets the full roster and everyone else gets joined', () => {
    const r = room();
    r.receive('c1', join('Ana'), 0);
    expect(roster(r.receive('c2', join('Ben'), 0))).toEqual([
      {
        to: ['c2'],
        msg: {
          type: 'welcome',
          you: B,
          players: [
            { id: A, name: 'Ana', colour: '#F9E08B' },
            { id: B, name: 'Ben', colour: '#F7B6C8' },
          ],
          spawn,
        },
      },
      { to: ['c1'], msg: { type: 'joined', player: { id: B, name: 'Ben', colour: '#F7B6C8' } } },
    ]);
  });

  test('a repeated join on one connection is ignored', () => {
    const r = room();
    r.receive('c1', join('Ana'), 0);
    expect(r.receive('c1', join('Ana again'), 10)).toEqual([]);
  });

  test('a closed connection is announced as left to the rest, once', () => {
    const r = room();
    r.receive('c1', join('Ana'), 0);
    r.receive('c2', join('Ben'), 0);
    expect(roster(r.disconnect('c1', 0))).toEqual([{ to: ['c2'], msg: { type: 'left', id: A } }]);
    expect(r.disconnect('c1', 0)).toEqual([]);
    expect(r.occupied).toBe(true);
    expect(r.disconnect('c2', 0)).toEqual([]);
    expect(r.occupied).toBe(false);
  });

  test('a connection that never joined is invisible', () => {
    const r = room();
    r.receive('c1', join('Ana'), 0);
    expect(r.receive('c9', pos(1), 0)).toEqual([]);
    expect(r.disconnect('c9', 0)).toEqual([]);
    r.tick(100);
    r.receive('c9', pos(5), 200);
    expect(r.tick(300)).toEqual([]);
  });

  test('malformed frames are dropped without a reply', () => {
    const r = room();
    expect(r.receive('c1', '{"type":"join","name":"","colour":"#F9E08B"}', 0)).toEqual([]);
    expect(r.occupied).toBe(false);
  });
});

describe('protocol window', () => {
  const outdated = [{ to: ['c1'], msg: { type: 'refused', reason: 'outdated' }, close: true }];

  test('a join below the window is refused outdated with no welcome, and joins nobody', () => {
    const r = room();
    expect(r.receive('c1', joinFrameAt(0, 'ana', 'Ana'), 0)).toEqual(outdated);
    expect(r.occupied).toBe(false);
  });

  test('outdated comes before room-closed, so an old page on a closed room still learns to reload', () => {
    const closed = new RoomCore({ roomId: ROOM, ttlMs: DAY });
    expect(closed.receive('c1', joinFrameAt(0, 'ana', 'Ana'), 0).out).toEqual(outdated);
  });

  test.each([['no protocol', undefined], ['protocol 2', 2], ['protocol 4, a newer page', 4]])('a join with %s is welcomed', (_label, protocol) => {
    const [first] = room().receive('c1', joinFrameAt(protocol, 'ana', 'Ana'), 0);
    expect(first?.msg).toMatchObject({ type: 'welcome', you: A });
  });
});

describe('a page from before formats (T82)', () => {
  const ev = (event: PlayerEvent) => encode({ type: 'event', id: newEventId(), event });
  /** Ana facilitates on a current page; Ben joins with a page of `protocol`. */
  function pair(protocol: number | undefined) {
    const core = openRoom();
    core.receive('ana', joinFrame('ana', 'Ana', 0), 0);
    core.receive('ana', encode({ type: 'claim', id: newEventId(), facToken: FAC }), 0);
    core.receive('ben', joinFrameAt(protocol, 'ben', 'Ben', 1), 0);
    return core;
  }
  const to = (step: Step, conn: string) => step.out.filter((d) => d.to.includes(conn)).map((d) => (d.msg.type === 'refused' ? `refused ${d.msg.reason}` : d.msg.type));

  test('it stays in a classic room, picking classic again included', () => {
    expect(to(pair(2).receive('ana', ev({ type: 'format/set', format: 'classic' }), 1), 'ben')).toEqual([]);
  });

  test.each([undefined, 2])('at protocol %s it is sent outdated when the format changes, and comes back as the same player', (protocol) => {
    const core = pair(protocol);
    const step = core.receive('ana', ev({ type: 'format/set', format: 'starfish' }), 1);
    expect(to(step, 'ben')).toEqual(['refused outdated']);
    expect(step.out.find((d) => d.to.includes('ben'))?.close).toBe(true);
    expect(to(step, 'ana')).toEqual(['left', 'view', 'ack']);
    const view = step.out.find((d) => d.msg.type === 'view')!.msg;
    expect(view.type === 'view' && view.view.players.map((p) => [p.name, p.present])).toEqual([['Ana', true], ['Ben', false]]);
    // Its own close arrives after: a no-op.
    expect(core.disconnect('ben', 2).out).toEqual([]);

    const back = core.receive('ben2', joinFrame('ben', 'Ben', 1), 3);
    expect(back.out[0]?.msg).toMatchObject({ type: 'welcome', you: idOf('ben') });
  });

  test('a current page is left alone when the format changes', () => {
    expect(to(pair(3).receive('ana', ev({ type: 'format/set', format: 'starfish' }), 1), 'ben')).toEqual(['view']);
  });

  test('it cannot join a room on another format: no player is made and a newer tab of the same player stays', () => {
    const core = pair(3);
    core.receive('ana', ev({ type: 'format/set', format: 'starfish' }), 1);
    for (const who of ['cyd', 'ben']) {
      expect(core.receive('late', joinFrameAt(2, who, 'Late', 2), 2)).toEqual({ persist: { kind: 'none' }, out: [{ to: ['late'], msg: { type: 'refused', reason: 'outdated' }, close: true }] });
    }
    const view = core.receive('ben', ev({ type: 'mood/log', mood: 2 }), 3).out.find((d) => d.msg.type === 'view')!.msg;
    expect(view.type === 'view' && view.view.players.map((p) => p.name)).toEqual(['Ana', 'Ben']);
  });
});

describe('snapshots', () => {
  test('a tick emits nothing when nothing changed', () => {
    const r = room();
    expect(r.tick(100)).toEqual([]);
    r.receive('c1', join('Ana'), 0);
    r.tick(100);
    expect(r.tick(200)).toEqual([]);
  });

  test('a tick after a change emits exactly one complete snapshot to everyone, then nothing', () => {
    const r = room();
    r.receive('c1', join('Ana'), 0);
    r.receive('c2', join('Ben'), 0);
    r.tick(100);
    r.receive('c1', pos(1), 150);
    r.receive('c2', pos(7, false), 160);
    expect(r.tick(200)).toEqual([
      {
        to: ['c1', 'c2'],
        msg: {
          type: 'snapshot',
          t: 200,
          players: [
            { id: A, x: 1, y: 0.8, z: 3, ry: 0, moving: true },
            { id: B, x: 7, y: 0.8, z: 3, ry: 0, moving: false },
          ],
        },
      },
    ]);
    expect(r.tick(300)).toEqual([]);
  });

  test('an unchanged pose does not mark the room changed', () => {
    const r = room();
    r.receive('c1', join('Ana'), 0);
    r.receive('c1', pos(1), 0);
    r.tick(100);
    r.receive('c1', pos(1), 200);
    expect(r.tick(300)).toEqual([]);
  });

  test('a newcomer to a still room gets positions on the next tick', () => {
    const r = room();
    r.receive('c1', join('Ana'), 0);
    r.receive('c1', pos(4, false), 0);
    r.tick(100);
    expect(r.tick(200)).toEqual([]);
    r.receive('c2', join('Ben'), 250);
    const [snap] = r.tick(300);
    expect(snap?.to).toEqual(['c1', 'c2']);
    expect(snap?.msg).toMatchObject({ type: 'snapshot', players: [{ id: A, x: 4 }] });
  });
});

describe('the 10 Hz clamp', () => {
  test('a burst of 20 pos 1 ms apart admits exactly the first', () => {
    const r = room();
    r.receive('c1', join('Ana'), 0);
    for (let i = 0; i < 20; i++) r.receive('c1', pos(i), 1 + i);
    expect(r.tick(100)[0]?.msg).toMatchObject({ type: 'snapshot', players: [{ x: 0 }] });
  });

  test(`a pos ${POS_MIN_GAP_MS} ms after the last accepted one is admitted`, () => {
    const r = room();
    r.receive('c1', join('Ana'), 0);
    for (let i = 0; i < 20; i++) r.receive('c1', pos(i), 1 + i);
    r.tick(50);
    r.receive('c1', pos(99), 1 + POS_MIN_GAP_MS - 1);
    expect(r.tick(100)).toEqual([]);
    r.receive('c1', pos(42), 1 + POS_MIN_GAP_MS);
    expect(r.tick(200)[0]?.msg).toMatchObject({ type: 'snapshot', players: [{ x: 42 }] });
  });

  test('a steady 10 Hz stream is admitted in full', () => {
    const r = room();
    r.receive('c1', join('Ana'), 0);
    for (let i = 0; i < 10; i++) {
      r.receive('c1', pos(i), i * 100);
      expect(r.tick(i * 100 + 50)[0]?.msg).toMatchObject({ players: [{ x: i }] });
    }
  });

  test('the clamp is per player', () => {
    const r = room();
    r.receive('c1', join('Ana'), 0);
    r.receive('c2', join('Ben'), 0);
    r.receive('c1', pos(1), 10);
    r.receive('c2', pos(2), 11);
    expect(r.tick(100)[0]?.msg).toMatchObject({ players: [{ id: A, x: 1 }, { id: B, x: 2 }] });
  });
});
