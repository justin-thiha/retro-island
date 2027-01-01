import { describe, expect, test } from 'vitest';
import { encode, type ClientMessage, type EventId, type ServerMessage, type WireRider } from '../src/net/protocol';
import { PLAYER_THROW_SPEED_MAX, REGRAB_GRACE_MS, THROWN_GRACE_MS } from '../src/toys/stack';
import { heightAt } from '../src/world/ground/height';
import { type Delivery, type Step } from './core';
import { FAC, idOf, joinFrame, openRoom } from './roomkit';

let eventCount = 0;
const eid = (): EventId => `00000000-0000-4000-8000-${String(++eventCount).padStart(12, '0')}` as EventId;

type Toys = Extract<ServerMessage, { type: 'toys' }>;
const WHO = ['ana', 'ben', 'cyd', 'dot'] as const;
type Who = (typeof WHO)[number];
const conn = (w: Who) => `c-${w}`;

function room() {
  const core = openRoom();
  let now = 1000;
  WHO.forEach((w, i) => core.receive(conn(w), joinFrame(w, w.toUpperCase(), i), now));
  core.receive(conn('ana'), encode({ type: 'claim', id: eid(), facToken: FAC }), now);
  // Throw players defaults off (D18); every test here starts with it on.
  core.receive(conn('ana'), encode({ type: 'extras', id: eid(), extras: { throwPlayers: true } }), now);
  const raw = (w: Who, msg: ClientMessage) => core.receive(conn(w), encode(msg), now);
  const at = (w: Who, x: number, z: number, y = heightAt(x, z)) => {
    now += 100;
    raw(w, { type: 'pos', x, y, z, ry: 0, moving: false });
  };
  WHO.forEach((w, i) => at(w, 16 + i * 0.5, -8));
  const free = (w: Who, busy = false) => raw(w, { type: 'busy', busy });
  WHO.forEach((w) => free(w));
  return {
    core,
    raw,
    at,
    free,
    grab: (w: Who, target: Who) => raw(w, { type: 'grabPlayer', id: eid(), target: idOf(target) }),
    throwTop: (w: Who, target: Who, v = { x: 6, y: 8, z: 0 }) => raw(w, { type: 'throwPlayer', id: eid(), target: idOf(target), v }),
    setDown: (w: Who, target: Who) => raw(w, { type: 'release', id: eid(), target: idOf(target) }),
    struggle: (w: Who) => raw(w, { type: 'struggle', id: eid() }),
    climb: (w: Who, onto: Who) => raw(w, { type: 'climb', id: eid(), onto: idOf(onto) }),
    advance: (ms: number) => (now += ms),
    get now() {
      return now;
    },
  };
}

const reply = (step: Step, w: Who) =>
  step.out.filter((d) => d.to.includes(conn(w))).map((d) => d.msg).find((m) => m.type === 'ack' || m.type === 'reject');
const acked = (step: Step, w: Who) => expect(reply(step, w)?.type).toBe('ack');
const refused = (step: Step, w: Who, code: string) => expect(reply(step, w)).toMatchObject({ type: 'reject', reason: { code } });
const ride = (rider: Who, mount: Who): WireRider => ({ rider: idOf(rider), mount: idOf(mount) });
const sorted = (rs: WireRider[]) => [...rs].sort((a, b) => (a.rider < b.rider ? -1 : 1));
const framesIn = (out: readonly Delivery[]) => out.map((d) => d.msg).filter((m): m is Toys => m.type === 'toys');
const ridersIn = (step: Step) => {
  const frames = framesIn(step.out);
  expect(frames).toHaveLength(1);
  return frames[0]!.riders ?? [];
};
const launchesIn = (step: Step) => step.out.filter((d) => d.msg.type === 'launch');

describe('grabbing a player', () => {
  test('lifts them onto your head and tells everyone at once, before the ack', () => {
    const r = room();
    const step = r.grab('ana', 'ben');
    acked(step, 'ana');
    expect(ridersIn(step)).toEqual([ride('ben', 'ana')]);
    const kinds = step.out.map((d) => d.msg.type);
    expect(kinds.indexOf('toys')).toBeLessThan(kinds.indexOf('ack'));
    expect(step.out.find((d) => d.msg.type === 'toys')!.to).toHaveLength(WHO.length);
  });

  test('a player whose client says it is busy (typing, on the board, respawning) cannot be grabbed', () => {
    const r = room();
    r.free('ben', true);
    refused(r.grab('ana', 'ben'), 'ana', 'player-unavailable');
    r.free('ben');
    acked(r.grab('ana', 'ben'), 'ana');
  });

  test('a client that never reported its input mode counts as busy', () => {
    const r = room();
    r.core.receive('c-new', joinFrame('eve', 'EVE', 7), r.now);
    r.core.receive('c-new', encode({ type: 'pos', x: 16, y: heightAt(16, -8), z: -8, ry: 0, moving: false }), r.now);
    refused(r.raw('ana', { type: 'grabPlayer', id: eid(), target: idOf('eve') }), 'ana', 'player-unavailable');
  });

  test('yourself, the absent, the far away and someone on a head are all unavailable', () => {
    const r = room();
    refused(r.grab('ana', 'ana'), 'ana', 'player-unavailable');
    refused(r.raw('ana', { type: 'grabPlayer', id: eid(), target: idOf('zed') }), 'ana', 'player-unavailable');
    r.at('cyd', 40, -8);
    refused(r.grab('ana', 'cyd'), 'ana', 'player-unavailable');
    acked(r.grab('ana', 'ben'), 'ana');
    r.at('dot', 16, -8);
    refused(r.grab('dot', 'ben'), 'dot', 'player-unavailable');
  });

  test('full hands: a carrier cannot grab a second player, and a carried player cannot grab anyone', () => {
    const r = room();
    acked(r.grab('ana', 'ben'), 'ana');
    refused(r.grab('ana', 'cyd'), 'ana', 'hands-full');
    refused(r.grab('ben', 'cyd'), 'ben', 'player-unavailable');
  });

  test('grabbing someone who carries someone lifts the whole stack', () => {
    const r = room();
    acked(r.grab('ben', 'cyd'), 'ben');
    const step = r.grab('ana', 'ben');
    acked(step, 'ana');
    expect(ridersIn(step)).toEqual(sorted([ride('cyd', 'ben'), ride('ben', 'ana')]));
  });

  test('a repeated grab of your own rider is acked and changes nothing', () => {
    const r = room();
    acked(r.grab('ana', 'ben'), 'ana');
    const again = r.grab('ana', 'ben');
    acked(again, 'ana');
    expect(framesIn(again.out)).toHaveLength(0);
  });

  test('throw players off sets every rider down, then refuses grabs and climbs, while card grabbing stays on', () => {
    const r = room();
    acked(r.grab('ben', 'cyd'), 'ben');
    acked(r.grab('ana', 'ben'), 'ana');
    const off = r.raw('ana', { type: 'extras', id: eid(), extras: { throwPlayers: false } });
    acked(off, 'ana');
    expect(off.persist.kind).toBe('save');
    // The frame that unmounts goes first, then one set-down launch per rider, then the ack.
    const kinds = off.out.map((d) => d.msg.type);
    expect(kinds).toEqual(['toys', 'launch', 'launch', 'ack']);
    const frame = framesIn(off.out)[0]!;
    expect(frame.riders).toBeUndefined();
    expect(frame.extras).toMatchObject({ throwPlayers: false, grab: true });
    expect(launchesIn(off).map((d) => (d.msg as { player: string }).player).sort()).toEqual([idOf('ben'), idOf('cyd')].sort());
    refused(r.grab('ana', 'ben'), 'ana', 'toys-off');
    refused(r.climb('cyd', 'ana'), 'cyd', 'toys-off');
  });

  test('a fresh room has throw players off', () => {
    const core = openRoom();
    core.receive('c-ana', joinFrame('ana', 'ANA', 0), 1);
    core.receive('c-ben', joinFrame('ben', 'BEN', 1), 1);
    const step = core.receive('c-ben', encode({ type: 'grabPlayer', id: eid(), target: idOf('ana') }), 2);
    expect(step.out.map((d) => d.msg).find((m) => m.type === 'reject')).toMatchObject({ reason: { code: 'toys-off' } });
  });
});

describe('throwing and setting down', () => {
  test('a throw releases only the top of the stack, with the impulse to everyone after the frame', () => {
    const r = room();
    acked(r.grab('ben', 'cyd'), 'ben');
    acked(r.grab('ana', 'ben'), 'ana');
    const v = { x: 5, y: 9, z: -2 };
    const step = r.throwTop('ana', 'cyd', v);
    acked(step, 'ana');
    expect(ridersIn(step)).toEqual([ride('ben', 'ana')]);
    const launches = launchesIn(step);
    expect(launches).toHaveLength(1);
    expect(launches[0]).toEqual({ to: WHO.map(conn), msg: { type: 'launch', player: idOf('cyd'), v } });
    const kinds = step.out.map((d) => d.msg.type);
    expect(kinds.indexOf('toys')).toBeLessThan(kinds.indexOf('launch'));
  });

  test('throwing someone who is not your top, or with nobody on your head, is refused', () => {
    const r = room();
    refused(r.throwTop('ana', 'ben'), 'ana', 'not-carrying');
    acked(r.grab('ben', 'cyd'), 'ben');
    acked(r.grab('ana', 'ben'), 'ana');
    refused(r.throwTop('ana', 'ben'), 'ana', 'not-carrying');
    refused(r.throwTop('ben', 'cyd'), 'ben', 'not-carrying');
  });

  test('a throw over the speed limit is refused and the rider stays put', () => {
    const r = room();
    acked(r.grab('ana', 'ben'), 'ana');
    refused(r.throwTop('ana', 'ben', { x: PLAYER_THROW_SPEED_MAX, y: 1, z: 0 }), 'ana', 'bad-throw');
    refused(r.grab('cyd', 'ben'), 'cyd', 'player-unavailable');
  });

  test('a thrown player has a grace before anyone can grab them again', () => {
    const r = room();
    acked(r.grab('ana', 'ben'), 'ana');
    acked(r.throwTop('ana', 'ben'), 'ana');
    r.advance(THROWN_GRACE_MS - 200);
    r.at('ben', 16, -8);
    refused(r.grab('cyd', 'ben'), 'cyd', 'player-unavailable');
    r.advance(200);
    acked(r.grab('cyd', 'ben'), 'cyd');
  });

  test('setting down launches a gentle toss along the carrier facing', () => {
    const r = room();
    acked(r.grab('ana', 'ben'), 'ana');
    const step = r.setDown('ana', 'ben');
    acked(step, 'ana');
    const [l] = launchesIn(step);
    const v = (l!.msg as Extract<ServerMessage, { type: 'launch' }>).v;
    expect(v.y).toBeGreaterThan(0);
    expect(v.z).toBeGreaterThan(0);
    expect(Math.hypot(v.x, v.y, v.z)).toBeLessThan(6);
  });
});

describe('wriggling free', () => {
  test('frees the wriggler with everyone above them, and hops them off', () => {
    const r = room();
    acked(r.grab('ben', 'cyd'), 'ben');
    acked(r.grab('ana', 'ben'), 'ana');
    const step = r.struggle('ben');
    acked(step, 'ben');
    expect(ridersIn(step)).toEqual([ride('cyd', 'ben')]);
    expect(launchesIn(step).map((d) => (d.msg as { player: string }).player)).toEqual([idOf('ben')]);
    r.advance(REGRAB_GRACE_MS - 1);
    refused(r.grab('ana', 'ben'), 'ana', 'player-unavailable');
  });

  test('a wriggle with nobody under you is a harmless ack', () => {
    const r = room();
    const step = r.struggle('ana');
    acked(step, 'ana');
    expect(framesIn(step.out)).toHaveLength(0);
    expect(launchesIn(step)).toHaveLength(0);
  });
});

describe('climbing onto a stack', () => {
  test('lands on the top of the stack, whoever you name in it must be the top', () => {
    const r = room();
    acked(r.grab('ana', 'ben'), 'ana');
    r.at('cyd', 16.3, -8, heightAt(16.3, -8) + 2.6);
    refused(r.climb('cyd', 'ana'), 'cyd', 'player-unavailable');
    const step = r.climb('cyd', 'ben');
    acked(step, 'cyd');
    expect(ridersIn(step)).toEqual(sorted([ride('ben', 'ana'), ride('cyd', 'ben')]));
  });

  test('onto a lone player, but not onto your own stack, a busy base or from afar', () => {
    const r = room();
    acked(r.grab('ana', 'ben'), 'ana');
    refused(r.climb('ana', 'ben'), 'ana', 'player-unavailable');
    r.free('dot', true);
    refused(r.climb('cyd', 'dot'), 'cyd', 'player-unavailable');
    r.at('cyd', 30, -8);
    r.free('dot');
    refused(r.climb('cyd', 'dot'), 'cyd', 'player-unavailable');
    r.at('cyd', 17.5, -8);
    acked(r.climb('cyd', 'dot'), 'cyd');
  });
});

describe('disconnects and the gather', () => {
  test('a carrier leaving drops their rider, whose own stack stays on them', () => {
    const r = room();
    acked(r.grab('ben', 'cyd'), 'ben');
    acked(r.grab('ana', 'ben'), 'ana');
    r.core.disconnect(conn('ana'), r.now);
    expect(framesIn(r.core.tick(r.now + 100))[0]!.riders).toEqual([ride('cyd', 'ben')]);
  });

  test('a middle rider leaving drops whoever rode on them', () => {
    const r = room();
    acked(r.grab('ben', 'cyd'), 'ben');
    acked(r.grab('ana', 'ben'), 'ana');
    r.core.disconnect(conn('ben'), r.now);
    expect(framesIn(r.core.tick(r.now + 100))[0]!.riders).toBeUndefined();
  });

  test('the gather takes every stack apart before the teleport', () => {
    const r = room();
    acked(r.grab('ana', 'ben'), 'ana');
    const step = r.raw('ana', { type: 'gather', id: eid() });
    const kinds = step.out.map((d) => d.msg.type);
    expect(kinds).toEqual(['toys', 'teleport', 'ack']);
    expect(framesIn(step.out)[0]!.riders).toBeUndefined();
  });
});
