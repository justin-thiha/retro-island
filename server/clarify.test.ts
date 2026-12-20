import { describe, expect, test } from 'vitest';
import { encode, type EventId } from '../src/net/protocol';
import type { PlayerView } from '../src/retro/project';
import type { CardId, PlayerEvent } from '../src/retro/types';
import type { Delivery } from './core';
import { FAC, joinFrame, openRoom } from './roomkit';

let eventCount = 0;
const eid = (): EventId => `00000000-0000-4000-8000-${String(++eventCount).padStart(12, '0')}` as EventId;

/**
 * Ana (c1) facilitates; Ben (c2) and Cyd (c3) each write two cards, revealed in
 * one batch, and the room moves to cluster.
 */
function clusterRoom() {
  const r = openRoom({ random: () => 0.5 });
  const views: Record<string, PlayerView> = {};
  const record = ({ out }: { readonly out: readonly Delivery[] }) => {
    for (const d of out) if (d.msg.type === 'view') for (const c of d.to) views[c] = d.msg.view;
    return out;
  };
  const send = (conn: string, event: PlayerEvent, id = eid()) => record(r.receive(conn, encode({ type: 'event', id, event }), 1));
  ['Ana', 'Ben', 'Cyd'].forEach((name, i) => record(r.receive(`c${i + 1}`, joinFrame(name.toLowerCase(), name, i), 0)));
  record(r.receive('c1', encode({ type: 'claim', id: eid(), facToken: FAC }), 0));
  send('c1', { type: 'phase/advance' });
  send('c1', { type: 'phase/advance' });
  for (const [conn, text] of [['c2', 'ben one'], ['c2', 'ben two'], ['c3', 'cyd one'], ['c3', 'cyd two']] as const) {
    send(conn, { type: 'card/add', column: 'well', text });
  }
  send('c1', { type: 'cards/reveal', force: false });
  send('c1', { type: 'phase/advance' });
  const card = (text: string): CardId => views.c1!.cards.find((c) => c.text === text)!.id;
  const ping = (conn: string, text: string, id = eid()) => ({ id, out: send(conn, { type: 'clarify/ping', card: card(text) }, id) });
  return { r, views, send, card, ping };
}

const to = (out: readonly Delivery[], conn: string) => out.filter((d) => d.to.includes(conn)).map((d) => d.msg);

describe('clarify nudge', () => {
  test('reaches only the author, and the asker and a bystander get just the ack or nothing', () => {
    const room = clusterRoom();
    const { id, out } = room.ping('c3', 'ben one');
    expect(to(out, 'c2')).toEqual([{ type: 'nudge', cardId: null }]);
    expect(to(out, 'c3')).toEqual([{ type: 'ack', id }]);
    expect(to(out, 'c1')).toEqual([]);
  });

  test('names the card only once authors are revealed', () => {
    const room = clusterRoom();
    const before = room.ping('c3', 'ben one');
    expect(before.out.map((d) => encode(d.msg)).join()).not.toContain(room.card('ben one'));
    room.send('c1', { type: 'authors/reveal' });
    const after = room.ping('c3', 'ben one');
    expect(to(after.out, 'c2')).toEqual([{ type: 'nudge', cardId: room.card('ben one') }]);
  });

  test('the frame never names anyone', () => {
    const room = clusterRoom();
    const { out } = room.ping('c3', 'ben one');
    const players = room.views.c1!.players.map((p) => p.id);
    expect(players).toHaveLength(3);
    for (const d of out) for (const p of players) expect(encode(d.msg)).not.toContain(p);
  });

  test('the asker gets the same frames whether the author is the bystander or is offline', () => {
    const present = clusterRoom();
    const offline = clusterRoom();
    offline.r.disconnect('c2', 2);
    const a = present.ping('c3', 'ben one');
    const b = offline.ping('c3', 'ben one');
    expect(to(a.out, 'c3')).toEqual([{ type: 'ack', id: a.id }]);
    expect(to(b.out, 'c3')).toEqual([{ type: 'ack', id: b.id }]);
    expect(b.out.some((d) => d.msg.type === 'nudge')).toBe(false);
  });

  test('the facilitator asking gets only the ack, the same as anyone', () => {
    const room = clusterRoom();
    const { id, out } = room.ping('c1', 'cyd two');
    expect(to(out, 'c1')).toEqual([{ type: 'ack', id }]);
    expect(to(out, 'c3')).toEqual([{ type: 'nudge', cardId: null }]);
  });

  test('pinging your own card nudges you', () => {
    const room = clusterRoom();
    const { id, out } = room.ping('c2', 'ben two');
    expect(to(out, 'c2')).toEqual([{ type: 'nudge', cardId: null }, { type: 'ack', id }]);
  });

  test('a ping on an unknown card is rejected to the asker and nudges nobody', () => {
    const room = clusterRoom();
    const id = eid();
    const out = room.send('c3', { type: 'clarify/ping', card: 'zzzzzzzzzzzz' as CardId }, id);
    expect(out).toEqual([{ to: ['c3'], msg: { type: 'reject', id, reason: { code: 'no-such-card' } } }]);
  });
});
