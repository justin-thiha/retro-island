import { createHash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { encode, type EventId, type FacToken } from '../src/net/protocol';
import type { PlayerView } from '../src/retro/project';
import { RULES } from '../src/retro/rules';
import type { PlayerEvent, PlayerId, ThemeId } from '../src/retro/types';
import { PHASE_STOP, STOPS } from '../src/world/ground/stops';
import { type Delivery, type Step } from './core';
import { FAC, joinFrame, openRoom } from './roomkit';

const TOKEN = FAC;
const WRONG = 'AAAAAAAAAAAAAAAAAAAAAg' as FacToken;
const HASH = createHash('sha256').update(TOKEN).digest('hex');

function counter(prefix: string): () => string {
  let n = 0;
  return () => `${prefix}${++n}`.padStart(12, '0');
}

let eventCount = 0;
const eid = (): EventId => `00000000-0000-4000-8000-${String(++eventCount).padStart(12, '0')}` as EventId;

/** Every frame the room sends, kept for the token absence checks. */
function harness() {
  const r = openRoom({ ids: counter('x'), random: () => 0.5 });
  const sent: Delivery[] = [];
  const views: Record<string, PlayerView> = {};
  const record = (step: Step) => {
    const out = [...step.out];
    sent.push(...out);
    for (const d of out) if (d.msg.type === 'view') for (const c of d.to) views[c] = d.msg.view;
    return out;
  };
  const join = (conn: string, name: string, colour: number) =>
    record(r.receive(conn, joinFrame(conn, name, colour), 0));
  const claim = (conn: string, facToken: FacToken, id = eid()) => record(r.receive(conn, encode({ type: 'claim', id, facToken }), 1));
  const gather = (conn: string, id = eid()) => record(r.receive(conn, encode({ type: 'gather', id }), 1));
  const send = (conn: string, event: PlayerEvent, id = eid()) => record(r.receive(conn, encode({ type: 'event', id, event }), 1));
  const disconnect = (conn: string) => record(r.disconnect(conn, 2));
  const idOf = (conn: string) => views[conn]!.you.id;
  return { r, sent, views, join, claim, gather, send, disconnect, idOf };
}

function threeJoined() {
  const h = harness();
  h.join('c1', 'Ana', 0);
  h.join('c2', 'Ben', 1);
  h.join('c3', 'Cyd', 2);
  return h;
}

/** Serialises Maps and Sets too, so private room state can be searched. */
function dump(value: unknown): string {
  return JSON.stringify(value, (_k, v: unknown) => (v instanceof Map ? [...v] : v instanceof Set ? [...v] : v));
}

const reasons = (out: Delivery[]) => out.map((d) => (d.msg.type === 'reject' ? d.msg.reason.code : d.msg.type));

describe('claim', () => {
  test('the first joiner is not facilitator', () => {
    const h = threeJoined();
    for (const c of ['c1', 'c2', 'c3']) {
      expect(h.views[c]!.you.isFacilitator).toBe(false);
      expect(h.views[c]!.facilitator).toBeNull();
    }
  });

  test('a claim grants the role, and neither the token nor its hash is sent or kept', () => {
    const h = threeJoined();
    const id = eid();
    const out = h.claim('c2', TOKEN, id);
    expect(out.at(-1)).toEqual({ to: ['c2'], msg: { type: 'ack', id } });
    expect(h.views.c2!.you.isFacilitator).toBe(true);
    expect(h.views.c1!.facilitator).toBe(h.idOf('c2'));
    expect(h.sent.map((d) => encode(d.msg)).join('\n')).not.toContain(TOKEN);
    expect(h.sent.map((d) => encode(d.msg)).join('\n')).not.toContain(HASH);
    const state = dump(h.r);
    expect(state).not.toContain(TOKEN);
    expect(state).not.toContain(HASH);
  });

  test('a token for another room is rejected even when nobody has claimed yet', () => {
    const h = threeJoined();
    const id = eid();
    expect(h.claim('c1', WRONG, id)).toEqual([{ to: ['c1'], msg: { type: 'reject', id, reason: { code: 'not-facilitator' } } }]);
    expect(h.views.c1!.facilitator).toBeNull();
  });

  test('a later wrong token is rejected not-facilitator and changes no view', () => {
    const h = threeJoined();
    h.claim('c1', TOKEN);
    const before = { ...h.views };
    const id = eid();
    expect(h.claim('c2', WRONG, id)).toEqual([{ to: ['c2'], msg: { type: 'reject', id, reason: { code: 'not-facilitator' } } }]);
    expect(h.views).toEqual(before);
    expect(h.views.c1!.you.isFacilitator).toBe(true);
  });

  test('the right token reclaims the role after a handover', () => {
    const h = threeJoined();
    h.claim('c1', TOKEN);
    h.send('c1', { type: 'facilitator/handover', to: h.idOf('c2') });
    expect(h.views.c2!.you.isFacilitator).toBe(true);
    expect(h.views.c1!.you.isFacilitator).toBe(false);
    expect(reasons(h.claim('c1', TOKEN)).at(-1)).toBe('ack');
    expect(h.views.c1!.you.isFacilitator).toBe(true);
    expect(h.views.c2!.you.isFacilitator).toBe(false);
  });

  test('nobody is promoted when the facilitator disconnects', () => {
    const h = threeJoined();
    h.claim('c1', TOKEN);
    const facilitator = h.idOf('c1');
    h.disconnect('c1');
    expect(h.views.c2!.facilitator).toBe(facilitator);
    expect(h.views.c2!.you.isFacilitator).toBe(false);
    expect(h.views.c3!.you.isFacilitator).toBe(false);
    expect(reasons(h.send('c2', { type: 'phase/advance' }))).toEqual(['not-facilitator']);
  });
});

describe('a non-facilitator', () => {
  const sample = (ids: { b: PlayerId; c: PlayerId }): PlayerEvent[] => {
    const theme = 'x00000000001' as ThemeId;
    return [
      { type: 'cards/reveal', force: false },
      { type: 'cards/reveal', force: true },
      { type: 'moods/close' },
      { type: 'room/purpose', text: 'p' },
      { type: 'room/icebreaker', text: 'i' },
      { type: 'room/close' },
      { type: 'phase/advance' },
      { type: 'phase/back' },
      { type: 'timer/set', durationMs: 60_000 },
      { type: 'timer/pause' },
      { type: 'timer/resume' },
      { type: 'timer/extend', ms: 60_000 },
      { type: 'previous/set', items: [{ text: 't', ownerHint: '', due: '' }] },
      { type: 'voting/close' },
      { type: 'topic/start', theme },
      { type: 'topic/extend', ms: 60_000 },
      { type: 'topic/end' },
      { type: 'topic/note', theme, text: 'x' },
      { type: 'next/set', player: ids.c },
      { type: 'confidence/close' },
      { type: 'rating/close' },
      { type: 'nudge/dismiss' },
      { type: 'health/set', statements: [] },
      { type: 'health/close' },
      { type: 'next/spin' },
      { type: 'retro/finish', header: '' },
      { type: 'facilitator/handover', to: ids.b },
      { type: 'player/remove', player: ids.c },
      { type: 'authors/reveal' },
      { type: 'agenda/set', minutes: { context: 9, review: 5, gather: 10, cluster: 10, vote: 20, actions: 10 } },
      { type: 'rules/set', rules: { pebbles: 4, maxOnOneTheme: 2, topics: 3, topicMinutes: 6 } },
      { type: 'format/set', format: 'starfish' },
    ];
  };

  test('has every facilitator event rejected not-facilitator, and nothing changes', () => {
    const h = threeJoined();
    h.claim('c1', TOKEN);
    const events = sample({ b: h.idOf('c2'), c: h.idOf('c3') });
    const facilitatorTypes = Object.entries(RULES).filter(([, rule]) => rule.who === 'facilitator').map(([type]) => type);
    expect(new Set(events.map((e) => e.type))).toEqual(new Set(facilitatorTypes));
    const before = { ...h.views };
    for (const event of events) expect(reasons(h.send('c2', event)), event.type).toEqual(['not-facilitator']);
    expect(h.views).toEqual(before);
  });

  test('has gather rejected not-facilitator with no teleport', () => {
    const h = threeJoined();
    h.claim('c1', TOKEN);
    const id = eid();
    expect(h.gather('c2', id)).toEqual([{ to: ['c2'], msg: { type: 'reject', id, reason: { code: 'not-facilitator' } } }]);
  });
});

describe('gather', () => {
  test('sends every connection a teleport to the current phase stop, then acks', () => {
    const h = threeJoined();
    h.claim('c1', TOKEN);
    h.send('c1', { type: 'phase/advance' });
    h.send('c1', { type: 'phase/advance' });
    const id = eid();
    const { x, z } = STOPS[PHASE_STOP.gather];
    expect(h.gather('c1', id)).toEqual([
      { to: ['c1', 'c2', 'c3'], msg: { type: 'teleport', x, z } },
      { to: ['c1'], msg: { type: 'ack', id } },
    ]);
    expect(STOPS.meadow).toMatchObject({ x, z });
  });
});

describe('remove', () => {
  test('ends the removed session: refused removed and close to it, left to the rest, gone from every later view', () => {
    const h = threeJoined();
    h.claim('c1', TOKEN);
    const cyd = h.idOf('c3');
    const id = eid();
    const out = h.send('c1', { type: 'player/remove', player: cyd }, id);
    expect(out.slice(0, 2)).toEqual([
      { to: ['c3'], msg: { type: 'refused', reason: 'removed' }, close: true },
      { to: ['c1', 'c2'], msg: { type: 'left', id: cyd } },
    ]);
    expect(out.slice(2).every((d) => !d.to.includes('c3'))).toBe(true);
    expect(out.at(-1)).toEqual({ to: ['c1'], msg: { type: 'ack', id } });
    expect(h.disconnect('c3')).toEqual([]);
    h.send('c1', { type: 'phase/advance' });
    for (const c of ['c1', 'c2']) expect(h.views[c]!.players.map((p) => p.id)).not.toContain(cyd);
    expect(reasons(h.gather('c1'))[0]).toBe('teleport');
    expect(h.sent.at(-2)!.to).toEqual(['c1', 'c2']);
  });

  test('a removed player who is away gets no frame', () => {
    const h = threeJoined();
    h.claim('c1', TOKEN);
    const cyd = h.idOf('c3');
    h.disconnect('c3');
    const out = h.send('c1', { type: 'player/remove', player: cyd });
    expect(out.flatMap((d) => d.to)).not.toContain('c3');
    expect(out.some((d) => d.msg.type === 'left')).toBe(false);
  });
});
