import { describe, expect, test } from 'vitest';
import { encode, PALETTE, type EventId, type ServerMessage } from '../src/net/protocol';
import type { PlayerView } from '../src/retro/project';
import { initialsFromName } from '../src/retro/rules';
import type { DraftId, PlayerEvent, PlayerId } from '../src/retro/types';
import { type Delivery } from './core';
import { RECENT_IDS, RetroAuthority } from './retro';
import { FAC, joinFrame, openRoom } from './roomkit';

function counter(prefix: string): () => string {
  let n = 0;
  return () => `${prefix}${++n}`.padStart(12, '0');
}

function room() {
  const core = openRoom({ ids: counter('x'), random: () => 0.5 });
  return {
    receive: (conn: string, raw: unknown, now: number): Delivery[] => [...core.receive(conn, raw, now).out],
    disconnect: (conn: string, now: number): Delivery[] => [...core.disconnect(conn, now).out],
    tick: (now: number): Delivery[] => core.tick(now),
  };
}

let eventCount = 0;
const eid = (n = ++eventCount): EventId => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` as EventId;
/** Ana joins as AN, Ben as BE (initials from the name): distinct per player, so a swapped attribution shows. */
const join = (name: string, colour: string = PALETTE[0]) => joinFrame(name, name, colour as never);
const ev = (event: PlayerEvent, id = eid()) => encode({ type: 'event', id, event });
const TOKEN = FAC;

const types = (out: Delivery[]) => out.map((d) => `${d.msg.type}>${d.to.join(',')}`);
const lastViewTo = (out: Delivery[], conn: string): PlayerView | undefined => {
  const d = out.filter((x) => x.msg.type === 'view' && x.to.includes(conn)).at(-1);
  return d?.msg.type === 'view' ? d.msg.view : undefined;
};
const msgs = (out: Delivery[]): ServerMessage[] => out.map((d) => d.msg);

/** A in c1, B in c2, C in c3, joined in that order; A then claims the facilitator link. */
function threeInRoom() {
  const r = room();
  const views: Record<string, PlayerView> = {};
  const track = (out: Delivery[]) => {
    for (const c of ['c1', 'c2', 'c3']) {
      const v = lastViewTo(out, c);
      if (v) views[c] = v;
    }
    return out;
  };
  track(r.receive('c1', join('Ana', PALETTE[0]), 0));
  track(r.receive('c2', join('Ben', PALETTE[1]), 0));
  track(r.receive('c3', join('Cyd', PALETTE[2]), 0));
  track(r.receive('c1', encode({ type: 'claim', id: eid(), facToken: TOKEN }), 0));
  const send = (conn: string, event: PlayerEvent, id = eid()) => track(r.receive(conn, ev(event, id), 1));
  const toGather = () => {
    send('c1', { type: 'phase/advance' });
    send('c1', { type: 'phase/advance' });
  };
  return { r, views, send, toGather, track };
}

describe('admission', () => {
  test('joining never makes anyone facilitator; the claim does', () => {
    const r = room();
    const out = r.receive('c1', join('Ana'), 0);
    expect(lastViewTo(out, 'c1')!.you.isFacilitator).toBe(false);
    expect(lastViewTo(out, 'c1')!.facilitator).toBeNull();
    const { views } = threeInRoom();
    expect(views.c1!.you.isFacilitator).toBe(true);
    expect(views.c2!.you.isFacilitator).toBe(false);
    expect(views.c3!.facilitator).toBe(views.c1!.you.id);
  });

  test('a taken colour is refused with the free colours, and the joiner gets no session', () => {
    const r = room();
    r.receive('c1', join('Ana', PALETTE[0]), 0);
    r.receive('c2', join('Ben', PALETTE[1]), 0);
    expect(r.receive('c3', join('Cyd', PALETTE[0]), 0)).toEqual([
      { to: ['c3'], msg: { type: 'refused', reason: 'colour-taken', free: PALETTE.slice(2) }, close: true },
    ]);
    expect(r.receive('c3', ev({ type: 'phase/advance' }), 1)).toEqual([]);
    expect(lastViewTo(r.receive('c3', join('Cyd', PALETTE[2]), 2), 'c3')!.players.map((p) => p.colour)).toEqual([
      PALETTE[0],
      PALETTE[1],
      PALETTE[2],
    ]);
  });

  test('a seventeenth joiner is refused and gets no session', () => {
    const r = room();
    for (let i = 0; i < 16; i++) r.receive(`c${i}`, join(`P${i}`, PALETTE[i]), 0);
    expect(r.receive('c99', join('Late'), 0)).toEqual([{ to: ['c99'], msg: { type: 'refused', reason: 'room-full' }, close: true }]);
    expect(r.receive('c99', ev({ type: 'phase/advance' }), 1)).toEqual([]);
  });

  test('join sends a view to every connection whose view changed, the joiner included', () => {
    const r = room();
    r.receive('c1', join('Ana'), 0);
    expect(types(r.receive('c2', join('Ben', PALETTE[1]), 0))).toEqual(['welcome>c2', 'joined>c1', 'view>c1', 'view>c2', 'toys>c2']);
  });
});

describe('events', () => {
  test('an accepted event sends each connection its view, then acks the sender', () => {
    const { send } = threeInRoom();
    const id = eid();
    const out = send('c1', { type: 'phase/advance' }, id);
    expect(types(out)).toEqual(['view>c1', 'view>c2', 'view>c3', 'ack>c1']);
    expect(out.at(-1)!.msg).toEqual({ type: 'ack', id });
    expect(lastViewTo(out, 'c2')!.phase).toBe('review');
  });

  test('an out-of-phase event is rejected to the sender alone, with the phases it opens in', () => {
    const { send } = threeInRoom();
    const id = eid();
    expect(send('c2', { type: 'card/add', column: 'well', text: 'Pairing helped' }, id)).toEqual([
      { to: ['c2'], msg: { type: 'reject', id, reason: { code: 'wrong-phase', opensIn: ['gather', 'cluster'] } } },
    ]);
  });

  test('a facilitator event from a player is rejected not-facilitator', () => {
    const { send } = threeInRoom();
    expect(msgs(send('c2', { type: 'phase/advance' }))).toEqual([
      expect.objectContaining({ type: 'reject', reason: { code: 'not-facilitator' } }),
    ]);
  });

  test('the same event id twice applies once; the repeat is acked with no views', () => {
    const { send, views } = threeInRoom();
    const id = eid();
    send('c1', { type: 'phase/advance' }, id);
    expect(send('c1', { type: 'phase/advance' }, id)).toEqual([{ to: ['c1'], msg: { type: 'ack', id } }]);
    send('c1', { type: 'phase/advance' });
    expect(views.c2!.phase).toBe('gather');
  });

  test('a rejected id is not remembered, so a retry is judged against the current state', () => {
    const { send, toGather } = threeInRoom();
    const id = eid();
    expect(msgs(send('c2', { type: 'card/add', column: 'well', text: 'x' }, id))[0]!.type).toBe('reject');
    toGather();
    expect(types(send('c2', { type: 'card/add', column: 'well', text: 'x' }, id))).toContain('ack>c2');
  });

  test(`the dedupe ring forgets the oldest of ${RECENT_IDS + 1} accepted ids`, () => {
    const { send } = threeInRoom();
    const first = eid();
    const second = eid();
    send('c1', { type: 'room/purpose', text: 'p0' }, first);
    send('c1', { type: 'room/purpose', text: 'p1' }, second);
    for (let i = 2; i <= RECENT_IDS; i++) send('c1', { type: 'room/purpose', text: `p${i}` });
    expect(types(send('c1', { type: 'room/purpose', text: 'again' }, second))).toEqual(['ack>c1']);
    expect(types(send('c1', { type: 'room/purpose', text: 'again' }, first))).toEqual(['view>c1', 'view>c2', 'view>c3', 'ack>c1']);
  });

  test('a malformed body with a readable id is rejected malformed', () => {
    const { r } = threeInRoom();
    const id = eid();
    const raw = JSON.stringify({ type: 'event', id, event: { type: 'card/add', column: 'well' } });
    expect(r.receive('c2', raw, 1)).toEqual([{ to: ['c2'], msg: { type: 'reject', id, reason: { code: 'malformed' } } }]);
  });

  test('a room event from a client never decodes, so a player cannot claim the facilitator role', () => {
    const { r, send, views } = threeInRoom();
    const id = eid();
    const raw = JSON.stringify({ type: 'event', id, event: { type: 'facilitator/claim', player: views.c2!.you.id } });
    expect(msgs(r.receive('c2', raw, 1))).toEqual([{ type: 'reject', id, reason: { code: 'malformed' } }]);
    expect(msgs(send('c2', { type: 'phase/advance' }))[0]).toMatchObject({ reason: { code: 'not-facilitator' } });
  });

  test('an event before join gets nothing back', () => {
    const r = room();
    expect(r.receive('c1', ev({ type: 'phase/advance' }), 0)).toEqual([]);
  });
});

describe('projections', () => {
  test('two connections get different projections of the same draft', () => {
    const { r, send, toGather, track, views } = threeInRoom();
    toGather();
    const out = send('c2', { type: 'card/add', column: 'improve', text: 'Standups ran long' });
    expect(lastViewTo(out, 'c2')!.myCards.map((c) => c.text)).toEqual(['Standups ran long']);
    // Stepped counts (D5 amendment): the draft reaches Ana's count only at the next refresh.
    expect(lastViewTo(out, 'c1')).toBeUndefined();
    track(r.tick(30_000));
    const ana = views.c1!;
    expect(ana.myCards).toEqual([]);
    expect(ana.cards).toEqual([]);
    expect(ana.pending).toEqual({ well: 0, improve: 1, ask: 0 });
    expect(JSON.stringify(ana)).not.toContain('Standups ran long');
  });

  test('an event that changes only the sender’s view sends no frame to anyone else', () => {
    const { send, toGather, views } = threeInRoom();
    toGather();
    send('c2', { type: 'card/add', column: 'well', text: 'first' });
    const ref = views.c2!.myCards[0]!.ref;
    expect(ref.kind).toBe('draft');
    const out = send('c2', { type: 'card/edit', card: { kind: 'draft', id: ref.id as DraftId }, text: 'edited' });
    expect(types(out)).toEqual(['view>c2', 'ack>c2']);
  });

  test('versions count frames per connection, and a later joiner starts at 1', () => {
    const { r, send } = threeInRoom();
    const out = send('c1', { type: 'phase/advance' });
    const versionOf = (conn: string) => {
      const d = out.find((x) => x.msg.type === 'view' && x.to[0] === conn)!.msg;
      return d.type === 'view' ? d.version : NaN;
    };
    expect([versionOf('c1'), versionOf('c2'), versionOf('c3')]).toEqual([5, 4, 3]);
    const late = r.receive('c4', join('Dee', PALETTE[3]), 2).find((d) => d.msg.type === 'view' && d.to[0] === 'c4')!;
    expect(late.msg).toMatchObject({ type: 'view', version: 1 });
  });

  test('a disconnect marks the player away in the others’ views and announces left', () => {
    const { r, views } = threeInRoom();
    const ben = views.c2!.you.id;
    const out = r.disconnect('c2', 5);
    expect(types(out)).toEqual(['left>c1,c3', 'view>c1', 'view>c3']);
    expect(lastViewTo(out, 'c1')!.players.find((p) => p.id === ben)!.present).toBe(false);
  });
});

describe('RetroAuthority', () => {
  test('a rejected admission leaves no player behind', () => {
    const a = new RetroAuthority({ ids: counter('x'), random: () => 0.5 });
    for (let i = 0; i < 16; i++) expect(a.admit(`p${i}`.padStart(12, '0') as PlayerId, `P${i}`, initialsFromName(`P${i}`), PALETTE[i]!, 0).ok).toBe(true);
    const late = 'late00000000' as PlayerId;
    expect(a.admit(late, 'Late', initialsFromName('Late'), PALETTE[0], 0)).toEqual({ ok: false, refusal: { reason: 'room-full' } });
    expect(a.view(late).players.some((p) => p.id === late)).toBe(false);
  });

  test('a colour clash lists every free colour in palette order and admits nobody', () => {
    const a = new RetroAuthority({ ids: counter('x'), random: () => 0.5 });
    a.admit('p00000000001' as PlayerId, 'Ana', initialsFromName('Ana'), PALETTE[3], 0);
    a.admit('p00000000002' as PlayerId, 'Ben', initialsFromName('Ben'), PALETTE[7], 0);
    const before = a.snapshot();
    expect(a.admit('p00000000003' as PlayerId, 'Cyd', initialsFromName('Cyd'), PALETTE[7], 0)).toEqual({
      ok: false,
      refusal: { reason: 'colour-taken', free: PALETTE.filter((_, i) => i !== 3 && i !== 7) },
    });
    expect(a.snapshot()).toBe(before);
  });

  test('a name of 24 emoji, the most the wire allows, is admitted', () => {
    const a = new RetroAuthority({ ids: counter('x'), random: () => 0.5 });
    const id = 'emoji0000000' as PlayerId;
    const name = '\u{1F600}'.repeat(24);
    expect(a.admit(id, name, initialsFromName('EM'), PALETTE[0], 0)).toMatchObject({ ok: true, player: { name } });
    expect(a.view(id).players.find((p) => p.id === id)?.name).toBe(name);
  });

  test('a colour still held by a removed player is taken, and is not offered as free', () => {
    const a = new RetroAuthority({ ids: counter('x'), random: () => 0.5 });
    const [fac, gone, next] = ['fac000000000', 'gone00000000', 'next00000000'] as [PlayerId, PlayerId, PlayerId];
    expect(a.admit(fac, 'Fay', initialsFromName('Fay'), PALETTE[0], 0).ok).toBe(true);
    a.claim(fac, 0);
    expect(a.admit(gone, 'Gus', initialsFromName('Gus'), PALETTE[1], 0).ok).toBe(true);
    expect(a.submit(fac, eid(), { type: 'player/remove', player: gone }, 1)).toEqual({ kind: 'accepted' });
    expect(a.admit(next, 'Nia', initialsFromName('Nia'), PALETTE[1], 2)).toEqual({
      ok: false,
      refusal: { reason: 'colour-taken', free: PALETTE.filter((_, i) => i !== 0 && i !== 1) },
    });
    expect(a.admit(next, 'Nia', initialsFromName('Nia'), PALETTE[2], 2)).toMatchObject({ ok: true, player: { colour: PALETTE[2] } });
  });
});

describe('stepped pending counts', () => {
  const viewsIn = (out: Delivery[]) => out.filter((d) => d.msg.type === 'view');

  test('a tick that is not due sends no view, even after a draft', () => {
    const { r, send, toGather } = threeInRoom();
    toGather();
    r.tick(10);
    send('c2', { type: 'card/add', column: 'well', text: 'ben draft' });
    expect(viewsIn(r.tick(10 + 29_999))).toEqual([]);
  });

  test('after a draft and a due tick, every viewer gets one view, the author included', () => {
    const { r, send, toGather } = threeInRoom();
    toGather();
    r.tick(10);
    const added = send('c2', { type: 'card/add', column: 'well', text: 'ben draft' });
    expect(viewsIn(added).map((d) => d.to)).toEqual([['c2']]);
    const out = r.tick(10 + 30_000);
    expect(viewsIn(out).map((d) => d.to)).toEqual([['c1'], ['c2'], ['c3']]);
    expect(lastViewTo(out, 'c1')!.pending).toEqual({ well: 1, improve: 0, ask: 0 });
    for (const c of ['c1', 'c2', 'c3']) expect(lastViewTo(out, c)!.pendingAt).toBe(10 + 30_000);
    expect(viewsIn(r.tick(10 + 30_100))).toEqual([]);
  });
});

describe('reveal authors', () => {
  test('authors/reveal before the first batch is rejected no-batch-yet to the facilitator alone', () => {
    const { r, toGather } = threeInRoom();
    toGather();
    const id = eid();
    expect(msgs(r.receive('c1', ev({ type: 'authors/reveal' }, id), 2))).toEqual([
      { type: 'reject', id, reason: { code: 'no-batch-yet' } },
    ]);
  });

  test('after the action every connection gets a view whose cards carry initials and colour', () => {
    const { send, toGather, views } = threeInRoom();
    toGather();
    send('c1', { type: 'card/add', column: 'improve', text: 'ana card' });
    send('c2', { type: 'card/add', column: 'well', text: 'ben card' });
    send('c3', { type: 'card/add', column: 'ask', text: 'cyd card' });
    send('c1', { type: 'cards/reveal', force: true });
    expect(JSON.stringify(views)).not.toContain('"author":');
    send('c1', { type: 'authors/reveal' });
    for (const c of ['c1', 'c2', 'c3']) {
      const byText = Object.fromEntries(views[c]!.cards.map((x) => [x.text, x.author]));
      expect(byText).toEqual({
        'ana card': { initials: 'AN', colour: PALETTE[0] },
        'ben card': { initials: 'BE', colour: PALETTE[1] },
        'cyd card': { initials: 'CY', colour: PALETTE[2] },
      });
    }
  });
});
