import { describe, expect, test } from 'vitest';
import { encode, type EventId, type ServerMessage } from '../src/net/protocol';
import type { PlayerView } from '../src/retro/project';
import type { PlayerEvent } from '../src/retro/types';
import type { Extras } from '../src/toys/extras';
import { REACTION_GAP_MS, REACTION_STEP_MS, type Reaction } from '../src/toys/reactions';
import type { Delivery, Step } from './core';
import { FAC, idOf, joinFrame, openRoom } from './roomkit';

let n = 0;
const eid = (): EventId => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` as EventId;
const WHO = ['ana', 'ben', 'cyd'] as const;
type Who = (typeof WHO)[number];
const conn = (w: Who) => `c-${w}`;
const EVERYONE = WHO.map(conn);
const TEXTS = ['one secret', 'two secret', 'three secret'];

const framesOf = <T extends ServerMessage['type']>(out: readonly Delivery[], type: T) =>
  out.filter((d): d is Delivery & { msg: Extract<ServerMessage, { type: T }> } => d.msg.type === type);

function reply(step: Step, to: string) {
  const r = step.out.filter((d) => d.to.includes(to)).map((d) => d.msg).find((m) => m.type === 'ack' || m.type === 'reject');
  return r?.type === 'reject' ? r.reason.code : r?.type;
}

function viewOf(step: Step, w: Who): PlayerView {
  const msg = step.out.filter((d) => d.to.includes(conn(w))).map((d) => d.msg).find((m) => m.type === 'view');
  if (msg?.type !== 'view') throw new Error(`no view for ${w}`);
  return msg.view;
}

/** Ana facilitates; Ben and Cyd play. The room is in gather with nothing revealed. */
function gathering() {
  const core = openRoom();
  const out: Delivery[] = [];
  let now = 1000;
  const keep = (step: Step) => {
    out.push(...step.out);
    return step;
  };
  WHO.forEach((w, i) => keep(core.receive(conn(w), joinFrame(w, w.toUpperCase(), i), now)));
  keep(core.receive(conn('ana'), encode({ type: 'claim', id: eid(), facToken: FAC }), now));
  const ok = (w: Who, event: PlayerEvent) => {
    const step = keep(core.receive(conn(w), encode({ type: 'event', id: eid(), event }), now));
    if (reply(step, conn(w)) !== 'ack') throw new Error(`${event.type} from ${w}: ${reply(step, conn(w))}`);
    return step;
  };
  for (let i = 0; i < 2; i++) ok('ana', { type: 'phase/advance' });
  const reactOn = (to: string, reaction: Reaction, on: 'head' | 'board') => keep(core.receive(to, encode({ type: 'react', id: eid(), reaction, on }), now));
  const tick = () => {
    const sent = core.tick(now);
    out.push(...sent);
    return framesOf(sent, 'toys');
  };
  const step = () => {
    now += 2 * REACTION_STEP_MS;
    return tick();
  };
  tick();
  return {
    core,
    ok,
    out,
    react: (w: Who, reaction: Reaction, on: 'head' | 'board') => reactOn(conn(w), reaction, on),
    reactOn,
    extras: (patch: Partial<Extras>) => keep(core.receive(conn('ana'), encode({ type: 'extras', id: eid(), extras: patch }), now)),
    join: (to: string, w: Who) => keep(core.receive(to, joinFrame(w, w.toUpperCase(), WHO.indexOf(w)), now)),
    pos: (w: Who, x: number) => keep(core.receive(conn(w), encode({ type: 'pos', x, y: 0, z: 0, ry: 0, moving: true }), now)),
    wait: (ms: number) => void (now += ms),
    tick,
    /** The toys frames once a new target's first count is due. */
    step,
    /** The counts of the one toys frame the end of the step sends. */
    counts: () => {
      const frames = step();
      expect(frames).toHaveLength(1);
      return frames[0]!.msg.reactionCounts;
    },
  };
}

/** The vote, closed, with two themes to discuss and three cards to project. */
function voting() {
  const r = gathering();
  TEXTS.forEach((text, i) => r.ok(WHO[i % 2 ? 1 : 2]!, { type: 'card/add', column: 'well', text }));
  const cards = viewOf(r.ok('ana', { type: 'cards/reveal', force: true }), 'ana').cards.map((c) => c.id);
  r.ok('ana', { type: 'phase/advance' });
  r.ok('ana', { type: 'theme/create', name: 'First', cards: [cards[0]!] });
  const themes = viewOf(r.ok('ana', { type: 'theme/create', name: 'Second', cards: [cards[1]!] }), 'ana').themes.map((t) => t.id);
  r.ok('ana', { type: 'phase/advance' });
  for (const theme of themes) r.ok('ben', { type: 'vote/cast', theme });
  r.ok('ana', { type: 'voting/close' });
  r.tick();
  return { ...r, cards, themes };
}

function discussing() {
  const r = voting();
  r.ok('ana', { type: 'topic/start', theme: r.themes[0]! });
  return r;
}

describe('the rate limit', () => {
  test.each([
    ['head', 'head'],
    ['head', 'board'],
    ['board', 'head'],
    ['board', 'board'],
  ] as const)('one reaction a second: after one on the %s, one on the %s waits', (first, second) => {
    const r = discussing();
    expect(reply(r.react('ben', 'clap', first), conn('ben'))).toBe('ack');
    r.wait(REACTION_GAP_MS - 1);
    expect(reply(r.react('ben', 'clap', second), conn('ben'))).toBe('too-soon');
    // The refused one did not start the wait again.
    r.wait(1);
    expect(reply(r.react('ben', 'clap', second), conn('ben'))).toBe('ack');
  });

  test('each player has their own', () => {
    const r = discussing();
    r.react('ben', 'clap', 'head');
    expect(reply(r.react('cyd', 'clap', 'head'), conn('cyd'))).toBe('ack');
  });

  test('a refused reaction reaches nobody else and counts nothing', () => {
    const r = discussing();
    r.react('ben', 'clap', 'head');
    for (const on of ['head', 'board'] as const) expect(r.react('ben', 'clap', on).out).toHaveLength(1);
    expect(r.tick()).toEqual([]);
  });

  test('leaving and coming back does not get round it', () => {
    const r = discussing();
    r.react('ben', 'clap', 'head');
    r.core.disconnect(conn('ben'), 1100);
    r.join('c-ben2', 'ben');
    r.wait(REACTION_GAP_MS - 1);
    expect(reply(r.reactOn('c-ben2', 'clap', 'head'), 'c-ben2')).toBe('too-soon');
    r.wait(1);
    expect(reply(r.reactOn('c-ben2', 'clap', 'head'), 'c-ben2')).toBe('ack');
  });

  test('nor does a second tab', () => {
    const r = discussing();
    r.react('ben', 'clap', 'board');
    r.join('c-ben2', 'ben');
    expect(reply(r.reactOn('c-ben2', 'clap', 'board'), 'c-ben2')).toBe('too-soon');
  });
});

describe('over the head', () => {
  test('everyone hears who reacted at once, before the ack, and no count moves', () => {
    const r = discussing();
    const step = r.react('ben', 'laugh', 'head');
    expect(step.out).toEqual([
      { to: EVERYONE, msg: { type: 'reaction', player: idOf('ben'), reaction: 'laugh' } },
      { to: [conn('ben')], msg: { type: 'ack', id: expect.any(String) } },
    ]);
    expect(step.persist.kind).toBe('none');
    expect(r.tick()).toEqual([]);
  });

  test('works with nothing to count for', () => {
    const r = gathering();
    expect(reply(r.react('ben', 'wave', 'head'), conn('ben'))).toBe('ack');
  });
});

describe("the board's count", () => {
  test('goes to everyone in one identical frame at the end of the step, and never as a reaction', () => {
    const r = discussing();
    const step = r.react('ben', 'heart', 'board');
    expect(step.out.map((d) => d.msg.type)).toEqual(['ack']);
    r.react('cyd', 'clap', 'board');
    r.wait(REACTION_GAP_MS);
    r.react('ben', 'clap', 'board');
    expect(r.tick()).toEqual([]);
    const frames = r.step();
    expect(frames).toHaveLength(1);
    expect(frames[0]!.to).toEqual(EVERYONE);
    expect(frames[0]!.msg.reactionCounts).toEqual({ target: { kind: 'topic', theme: r.themes[0] }, counts: { clap: 2, heart: 1 } });
    // In the wheel's order, not the order they came in.
    expect(Object.keys(frames[0]!.msg.reactionCounts!.counts)).toEqual(['clap', 'heart']);
    expect(framesOf(r.out, 'reaction')).toEqual([]);
  });

  test('a later joiner gets it too', () => {
    const r = discussing();
    r.react('ben', 'heart', 'board');
    expect(framesOf(r.join('c-cyd2', 'cyd').out, 'toys')[0]!.msg.reactionCounts).toBeUndefined();
    r.step();
    expect(framesOf(r.join('c-ana2', 'ana').out, 'toys')[0]!.msg.reactionCounts?.counts).toEqual({ heart: 1 });
  });

  test('is about the running topic before the card on the crystal, and starts again as that changes', () => {
    const r = voting();
    r.ok('ana', { type: 'crystal/place', card: r.cards[0]! });
    r.react('ben', 'clap', 'board');
    expect(r.counts()).toEqual({ target: { kind: 'crystal', card: r.cards[0] }, counts: { clap: 1 } });

    r.ok('ana', { type: 'topic/start', theme: r.themes[0]! });
    expect(r.counts()).toBeUndefined();
    r.react('cyd', 'heart', 'board');
    expect(r.counts()).toEqual({ target: { kind: 'topic', theme: r.themes[0] }, counts: { heart: 1 } });

    r.ok('ana', { type: 'topic/start', theme: r.themes[1]! });
    expect(r.counts()).toBeUndefined();
    r.ok('ana', { type: 'topic/end' });
    r.wait(REACTION_GAP_MS);
    r.react('ben', 'wave', 'board');
    expect(r.counts()).toEqual({ target: { kind: 'crystal', card: r.cards[0] }, counts: { wave: 1 } });

    r.ok('ana', { type: 'crystal/place', card: r.cards[1]! });
    expect(r.counts()).toBeUndefined();
    r.ok('ana', { type: 'crystal/clear' });
    expect(r.tick()).toEqual([]);
  });

  test('leaves a topic nobody can see: once the retro moves on, the card on the crystal takes over', () => {
    const r = discussing();
    r.react('ben', 'clap', 'board');
    r.step();
    r.ok('ana', { type: 'crystal/place', card: r.cards[0]! });
    expect(r.tick()).toEqual([]);
    expect(viewOf(r.ok('ana', { type: 'phase/advance' }), 'ben').topic).toBeNull();
    expect(r.counts()).toBeUndefined();
    r.react('cyd', 'clap', 'board');
    expect(r.counts()?.target).toEqual({ kind: 'crystal', card: r.cards[0] });
  });

  test('stays through a change that leaves the topic running', () => {
    const r = discussing();
    r.react('ben', 'clap', 'board');
    r.step();
    r.ok('ana', { type: 'topic/extend', ms: 60_000 });
    expect(r.tick()).toEqual([]);
  });

  test('is refused before any card is revealed, and that leaves the next one free to go', () => {
    const r = gathering();
    r.ok('ben', { type: 'card/add', column: 'well', text: 'hidden' });
    const step = r.react('ben', 'clap', 'board');
    expect(reply(step, conn('ben'))).toBe('no-topic');
    expect(step.out).toHaveLength(1);
    expect(r.tick()).toEqual([]);
    expect(reply(r.react('ben', 'clap', 'head'), conn('ben'))).toBe('ack');
  });
});

describe('when the count moves', () => {
  /** What everyone else hears while Cyd walks about and reacts on the island, and Ben reacts on the board at `pressAt`. */
  const heard = (pressAt: number | null) => {
    const r = discussing();
    const frames: { at: number; msgs: ServerMessage[] }[] = [];
    for (let at = 0; at <= 3 * REACTION_STEP_MS; at += 100) {
      const from = r.out.length;
      r.pos('cyd', at / 1000);
      if (at % 1200 === 0) r.react('cyd', 'laugh', 'head');
      if (at === pressAt) r.react('ben', 'heart', 'board');
      r.tick();
      const msgs = r.out.slice(from).filter((d) => d.to.includes(conn('ana'))).map((d) => d.msg);
      if (msgs.length) frames.push({ at, msgs });
      r.wait(100);
    }
    // Each room mints its own theme IDs.
    return JSON.parse(JSON.stringify(frames).replaceAll(r.themes[0]!, 'theme')) as typeof frames;
  };
  const rises = (frames: ReturnType<typeof heard>) => frames.filter((f) => f.msgs.some((m) => m.type === 'toys' && m.reactionCounts)).map((f) => f.at);

  test('the frames are the same whenever in the step the press came, so nobody seen busy just then is ruled out', () => {
    // The topic starts 1000 ms into a step, so the first full one ends 9000 ms later.
    const early = heard(200);
    expect(rises(early)).toEqual([2 * REACTION_STEP_MS - 1000]);
    for (const at of [1200, 3900, 4100, 8900]) expect(heard(at)).toEqual(early);
  });

  test('a press after a quiet spell still waits for the end of its step', () => {
    expect(rises(heard(2 * REACTION_STEP_MS + 500))).toEqual([3 * REACTION_STEP_MS - 1000]);
  });

  test.each(['topic', 'emotes'] as const)('a %s that starts late in a step gives its first count a whole step more', (what) => {
    const r = voting();
    if (what === 'emotes') {
      r.ok('ana', { type: 'topic/start', theme: r.themes[0]! });
      r.extras({ emotes: false });
    }
    r.wait(REACTION_STEP_MS - 1000 - 300);
    if (what === 'emotes') r.extras({ emotes: true });
    else r.ok('ana', { type: 'topic/start', theme: r.themes[0]! });
    r.react('ben', 'heart', 'board');
    r.tick();
    r.wait(300);
    expect(r.tick()).toEqual([]);
    r.wait(REACTION_STEP_MS - 1);
    expect(r.tick()).toEqual([]);
    r.wait(1);
    expect(r.tick()[0]!.msg.reactionCounts?.counts).toEqual({ heart: 1 });
  });

  test("another player's toys frame does not carry it early", () => {
    const r = discussing();
    r.react('ben', 'heart', 'board');
    const [frame] = framesOf(r.extras({ grab: false }).out, 'toys');
    expect(frame!.msg).not.toHaveProperty('reactionCounts');
  });

  test('ones still waiting go with their topic, and nobody hears of them', () => {
    const r = discussing();
    r.react('ben', 'heart', 'board');
    r.ok('ana', { type: 'topic/end' });
    expect(r.step()).toEqual([]);
  });
});

describe('emotes off', () => {
  test('refuses both places and drops the counts for everyone, for good', () => {
    const r = discussing();
    r.react('ben', 'clap', 'board');
    expect(r.counts()?.counts).toEqual({ clap: 1 });
    const off = framesOf(r.extras({ emotes: false }).out, 'toys');
    expect(off).toHaveLength(1);
    expect(off[0]!.to).toEqual(EVERYONE);
    expect(off[0]!.msg).not.toHaveProperty('reactionCounts');
    for (const on of ['head', 'board'] as const) expect(reply(r.react('cyd', 'clap', on), conn('cyd'))).toBe('toys-off');
    expect(framesOf(r.extras({ emotes: true }).out, 'toys')[0]!.msg).not.toHaveProperty('reactionCounts');
  });
});

test('no counts name a player, and no frame with a reaction in it holds card text (D5)', () => {
  const r = voting();
  r.ok('ana', { type: 'crystal/place', card: r.cards[0]! });
  for (const start of [null, r.themes[0]!]) {
    if (start) r.ok('ana', { type: 'topic/start', theme: start });
    for (const w of WHO) r.react(w, 'clap', 'board');
    r.step();
    r.wait(REACTION_GAP_MS);
    for (const w of WHO) r.react(w, 'heart', 'head');
    r.tick();
    r.wait(REACTION_GAP_MS);
  }
  const heads = framesOf(r.out, 'reaction').map((d) => d.msg);
  const counted = framesOf(r.out, 'toys').flatMap((d) => (d.msg.reactionCounts ? [d.msg] : []));
  expect(heads).toHaveLength(6);
  expect(counted).toHaveLength(2);
  for (const m of heads) expect(Object.keys(m).sort()).toEqual(['player', 'reaction', 'type']);
  for (const m of [...heads, ...counted]) for (const text of TEXTS) expect(encode(m)).not.toContain(text);
  for (const m of counted) for (const w of WHO) expect(encode(m)).not.toContain(idOf(w));
});
