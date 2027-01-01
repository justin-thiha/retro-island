import { describe, expect, test } from 'vitest';
import { encode, type EventId, type ServerMessage } from '../src/net/protocol';
import type { PlayerView } from '../src/retro/project';
import type { PlayerEvent } from '../src/retro/types';
import type { Step } from './core';
import { decodeRecord } from './record';
import { FAC, idOf, joinFrame, openRoom } from './roomkit';

let n = 0;
const eid = (): EventId => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` as EventId;
const WHO = ['ana', 'ben', 'cyd'] as const;
type Who = (typeof WHO)[number];
const conn = (w: Who) => `c-${w}`;

/** Ana facilitates; Ben and Cyd play. The vote's first topic is running. */
function discussing() {
  const core = openRoom();
  let now = 1000;
  WHO.forEach((w, i) => core.receive(conn(w), joinFrame(w, w.toUpperCase(), i), now));
  core.receive(conn('ana'), encode({ type: 'claim', id: eid(), facToken: FAC }), now);
  const send = (w: Who, event: PlayerEvent) => core.receive(conn(w), encode({ type: 'event', id: eid(), event }), ++now);
  const ok = (w: Who, event: PlayerEvent) => {
    const step = send(w, event);
    const r = reply(step, w);
    if (r?.type !== 'ack') throw new Error(`${event.type} from ${w}: ${JSON.stringify(r)}`);
    return step;
  };
  for (let i = 0; i < 2; i++) ok('ana', { type: 'phase/advance' });
  ok('ben', { type: 'card/add', column: 'well', text: 'one' });
  ok('cyd', { type: 'card/add', column: 'well', text: 'two' });
  const [c1, c2] = viewOf(ok('ana', { type: 'cards/reveal', force: true }), 'ana')!.cards.map((c) => c.id);
  ok('ana', { type: 'phase/advance' });
  const theme = viewOf(ok('ana', { type: 'theme/create', name: 'Theme', cards: [c1!, c2!] }), 'ana')!.themes[0]!.id;
  ok('ana', { type: 'phase/advance' });
  ok('ben', { type: 'vote/cast', theme });
  ok('ana', { type: 'voting/close' });
  ok('ana', { type: 'topic/start', theme });
  const extras = (patch: { raiseHand: boolean }) => core.receive(conn('ana'), encode({ type: 'extras', id: eid(), extras: patch }), ++now);
  return { core, send, ok, view: viewOf, extras, get now() { return now; } };
}

function reply(step: Step, w: Who): ServerMessage | undefined {
  return step.out.filter((d) => d.to.includes(conn(w))).map((d) => d.msg).find((m) => m.type === 'ack' || m.type === 'reject');
}

function viewOf(step: Step, w: Who): PlayerView | null {
  const msg = step.out.filter((d) => d.to.includes(conn(w))).map((d) => d.msg).find((m) => m.type === 'view');
  return msg?.type === 'view' ? msg.view : null;
}

describe('raise hand in the room', () => {
  test('a raise reaches every view in order, and the facilitator lowers a hand', () => {
    const r = discussing();
    r.ok('ben', { type: 'hand/raise' });
    const step = r.ok('cyd', { type: 'hand/raise' });
    for (const w of WHO) expect(r.view(step, w)?.hands).toEqual([idOf('ben'), idOf('cyd')]);
    const lowered = r.ok('ana', { type: 'hand/lower', player: idOf('cyd') });
    for (const w of WHO) expect(r.view(lowered, w)?.hands).toEqual([idOf('ben')]);
  });

  test('a player field on the raise is dropped at the wire: the sender is the one raised', () => {
    const r = discussing();
    const step = r.ok('ben', { type: 'hand/raise', player: idOf('cyd') } as unknown as PlayerEvent);
    expect(r.view(step, 'ana')?.hands).toEqual([idOf('ben')]);
  });

  test('while raiseHand is off a raise is refused with toys-off and changes nothing', () => {
    const r = discussing();
    expect(reply(r.extras({ raiseHand: false }), 'ana')?.type).toBe('ack');
    const step = r.send('ben', { type: 'hand/raise' });
    expect(reply(step, 'ben')).toMatchObject({ type: 'reject', reason: { code: 'toys-off' } });
    expect(step.persist.kind).toBe('none');
    expect(step.out.some((d) => d.msg.type === 'view')).toBe(false);
  });

  test('switching raiseHand off empties the queue in the same step, saved and sent to every view', () => {
    const r = discussing();
    r.ok('ben', { type: 'hand/raise' });
    r.ok('cyd', { type: 'hand/raise' });
    const off = r.extras({ raiseHand: false });
    expect(reply(off, 'ana')?.type).toBe('ack');
    if (off.persist.kind !== 'save') throw new Error('expected a save');
    expect(decodeRecord(off.persist.record).retro.hands).toEqual([]);
    for (const w of WHO) expect(r.view(off, w)?.hands).toEqual([]);
    // The ack still comes last, after the views it caused.
    expect(off.out.at(-1)?.msg.type).toBe('ack');
  });

  test('switching another extra leaves the queue alone and sends no view', () => {
    const r = discussing();
    r.ok('ben', { type: 'hand/raise' });
    const step = r.core.receive(conn('ana'), encode({ type: 'extras', id: eid(), extras: { emotes: false } }), r.now + 1);
    expect(step.out.some((d) => d.msg.type === 'view')).toBe(false);
  });

  test('leaving the room lowers the hand', () => {
    const r = discussing();
    r.ok('ben', { type: 'hand/raise' });
    r.ok('cyd', { type: 'hand/raise' });
    const left = r.core.disconnect(conn('ben'), r.now + 1);
    expect(r.view(left, 'ana')?.hands).toEqual([idOf('cyd')]);
  });
});

describe('a record saved before T69', () => {
  test('decodes with an empty queue', () => {
    const r = discussing();
    const step = r.ok('ben', { type: 'hand/raise' });
    if (step.persist.kind !== 'save') throw new Error('expected a save');
    const record = JSON.parse(step.persist.record);
    delete record.retro.hands;
    expect(decodeRecord(JSON.stringify(record)).retro.hands).toEqual([]);
  });
});
