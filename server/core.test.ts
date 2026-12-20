import { describe, expect, test } from 'vitest';
import { encode } from '../src/net/protocol';
import { STOPS } from '../src/world/ground/stops';
import { POS_MIN_GAP_MS, type Delivery } from './core';
import { idOf, joinFrame, openRoom } from './roomkit';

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
