import { DEFAULT_MINUTES, DEFAULT_RULES } from '../../retro/plan';
import { describe, expect, test } from 'vitest';
import type { MyCard, PlayerView, PublicCard } from '../../retro/project';
import type { Action, ActionId, Author, CardId, Column, DraftId, HexColour, Initials, Phase, PlayerId, ThemeId } from '../../retro/types';
import { STOPS } from '../ground/stops';
import { authorPlates, BLOCK_SIZE, beacon, brazier, burnFraction, flags, gatherBlocks, MONOLITHS, PAD_RADIUS, pebbles, towers } from './layout';

const flat = () => 2;
const me = 'player-me' as PlayerId;
const t1 = 'theme-1' as ThemeId;
const t2 = 'theme-2' as ThemeId;

function view(over: Partial<PlayerView> = {}): PlayerView {
  return {
    you: { id: me, isFacilitator: false, pebblesLeft: 3 },
    closed: false,
    phase: 'gather',
    startedAt: null,
    timer: { kind: 'idle', durationMs: 60_000 },
    facilitator: null,
    players: [],
    purpose: '',
    icebreaker: '',
    plan: { minutes: DEFAULT_MINUTES },
    rules: DEFAULT_RULES,
    rulesOpen: true,
    mood: { kind: 'open', logged: 0, mine: null },
    previous: [],
    pending: { well: 0, improve: 0, ask: 0 },
    myCards: [],
    cards: [],
    batches: 0,
    themes: [],
    votes: { kind: 'open', mine: [], spent: 0 },
    topic: null,
    discussed: [],
    actions: [],
    nextFacilitator: null,
    crystal: null,
    finish: null,
    authorsRevealed: false,
    ...over,
  };
}

const card = (id: string, column: Column, theme: ThemeId | null = null): PublicCard => ({ id: id as CardId, column, text: id, theme });
const draft = (id: string, column: Column): MyCard => ({ ref: { kind: 'draft', id: id as DraftId }, column, text: id });
const ownRevealed = (id: string, column: Column): MyCard => ({ ref: { kind: 'revealed', id: id as CardId }, column, text: id });
const perColumn = <T extends { column: Column }>(xs: readonly T[]) => ({
  well: xs.filter((x) => x.column === 'well').length,
  improve: xs.filter((x) => x.column === 'improve').length,
  ask: xs.filter((x) => x.column === 'ask').length,
});

describe('gatherBlocks', () => {
  test("own drafts are named by DraftId; others' pending cards are anonymous counts; own revealed cards are drawn once, readable", () => {
    const v = view({
      pending: { well: 2, improve: 0, ask: 1 },
      myCards: [draft('d1', 'well'), draft('d2', 'improve'), ownRevealed('c1', 'ask')],
      cards: [card('c1', 'ask'), card('c2', 'well')],
    });
    const { faceDown, drafts, revealed } = gatherBlocks(v, flat);
    expect(perColumn(faceDown)).toEqual({ well: 2, improve: 0, ask: 1 });
    expect(faceDown.every((b) => Object.keys(b).sort().join() === 'column,x,y,yaw,z')).toBe(true);
    expect(drafts.map((b) => [b.draft, b.column])).toEqual([
      ['d1', 'well'],
      ['d2', 'improve'],
    ]);
    expect(revealed.map((b) => [b.card, b.column])).toEqual([
      ['c2', 'well'],
      ['c1', 'ask'],
    ]);
  });

  test('per column the order is loose revealed, own drafts, then others: the spots match the merged count', () => {
    const v = view({ pending: { well: 2, improve: 0, ask: 0 }, myCards: [draft('d1', 'well')], cards: [card('c1', 'well')] });
    const split = gatherBlocks(v, flat);
    const merged = gatherBlocks(view({ pending: { well: 3, improve: 0, ask: 0 }, cards: [card('c1', 'well')] }), flat);
    const spot = (b: { x: number; z: number }) => `${b.x.toFixed(2)},${b.z.toFixed(2)}`;
    expect(split.revealed.map(spot)).toEqual(merged.revealed.map(spot));
    expect([...split.drafts, ...split.faceDown].map(spot)).toEqual(merged.faceDown.map(spot));
  });

  test('cards already in a theme leave the monolith for their tower', () => {
    const v = view({ phase: 'cluster', cards: [card('c1', 'well', t1), card('c2', 'well')], themes: [{ id: t1, name: 'one' }] });
    expect(gatherBlocks(v, flat).revealed.map((b) => b.card)).toEqual(['c2']);
  });

  test('every block lands nearest its own column monolith, on the ground, with no two in one spot', () => {
    const v = view({ pending: { well: 9, improve: 6, ask: 5 }, myCards: [draft('d1', 'improve')], cards: [card('c1', 'improve'), card('c2', 'ask')] });
    const { faceDown, drafts, revealed } = gatherBlocks(v, flat);
    const all = [...faceDown, ...drafts, ...revealed];
    for (const b of all) {
      const nearest = [...MONOLITHS].sort((m, n) => Math.hypot(m.x - b.x, m.z - b.z) - Math.hypot(n.x - b.x, n.z - b.z))[0];
      expect(nearest?.column).toBe(b.column);
      expect(b.y).toBeGreaterThan(flat());
    }
    expect(new Set(all.map((b) => `${b.x.toFixed(2)},${b.z.toFixed(2)}`)).size).toBe(all.length);
  });
});

describe('authorPlates', () => {
  const by = (initials: string, colour: string): Author => ({ initials: initials as Initials, colour: colour as HexColour });
  const jmSky = by('JM', '#A9D8F5');
  const jmMint = by('JM', '#A8E6C4');
  const an = by('AN', '#F4A6A6');
  const signed = (id: string, column: Column, author: Author): PublicCard => ({ ...card(id, column), author });

  test('before authors are revealed no cube gets a plate', () => {
    const v = view({ cards: [card('c1', 'well'), card('c2', 'ask')], themes: [] });
    expect(authorPlates(gatherBlocks(v, flat).revealed)).toEqual([]);
    expect(authorPlates(towers(view({ cards: [{ ...card('c3', 'well'), theme: t1 }], themes: [{ id: t1, name: 'T' }] }), flat).flatMap((t) => t.cards))).toEqual([]);
  });

  test('one group per initials and colour, so two JM authors in different colours never share a plate', () => {
    const v = view({ cards: [signed('c1', 'well', jmSky), signed('c2', 'well', an), signed('c3', 'ask', jmMint), signed('c4', 'ask', jmSky)] });
    const groups = authorPlates(gatherBlocks(v, flat).revealed);
    const summary = Object.fromEntries(groups.map((g) => [g.key, g.plates.map((p) => p.card).sort()]));
    expect(summary).toEqual({ 'JM|#A9D8F5': ['c1', 'c4'], 'AN|#F4A6A6': ['c2'], 'JM|#A8E6C4': ['c3'] });
    for (const g of groups) expect(g.author).toEqual(g.key.startsWith('AN') ? an : g.key.endsWith('F5') ? jmSky : jmMint);
  });

  test('each plate sits on the face of its own cube that the block yaw turns to the trail', () => {
    const v = view({ cards: [signed('c1', 'improve', an)] });
    const [block] = gatherBlocks(v, flat).revealed;
    const [plate] = authorPlates([block!])[0]!.plates;
    const dx = plate!.x - block!.x;
    const dz = plate!.z - block!.z;
    expect(Math.hypot(dx, dz)).toBeCloseTo(BLOCK_SIZE / 2 + 0.01);
    expect(Math.atan2(dx, dz)).toBeCloseTo(block!.yaw);
    expect(plate!.yaw).toBe(block!.yaw);
    expect(plate!.y).toBe(block!.y);
  });

  test('tower cubes carry plates too', () => {
    const v = view({ phase: 'cluster', cards: [{ ...signed('c1', 'well', an), theme: t1 }, { ...signed('c2', 'ask', jmSky), theme: t1 }], themes: [{ id: t1, name: 'T' }] });
    const groups = authorPlates(towers(v, flat).flatMap((t) => t.cards));
    expect(groups.flatMap((g) => g.plates.map((p) => p.card)).sort()).toEqual(['c1', 'c2']);
  });
});

describe('towers', () => {
  const themed = view({
    phase: 'cluster',
    themes: [
      { id: t1, name: 'one' },
      { id: t2, name: 'two' },
    ],
    cards: [card('a', 'well', t1), card('b', 'ask', t1), card('c', 'improve', t1), card('d', 'well', t2), card('e', 'well')],
  });

  test('one tower per theme, as tall as its card count, holding exactly its cards', () => {
    const built = towers(themed, flat);
    expect(built.map((t) => [t.theme, t.cards.map((c) => c.card)])).toEqual([
      [t1, ['a', 'b', 'c']],
      [t2, ['d']],
    ]);
    const [tall, short] = built;
    expect(tall!.top - tall!.base.y).toBeGreaterThan(3 * (short!.top - short!.base.y) - 0.5);
    for (const t of built) for (const c of t.cards) expect(c.y).toBeLessThan(t.top);
  });

  test('towers stand at the stacking ground before voting and at the ridge from voting on', () => {
    const near = (p: { x: number; z: number }, stop: 'stack' | 'ridge') => Math.hypot(p.x - STOPS[stop].x, p.z - STOPS[stop].z) <= STOPS[stop].r;
    const at = (phase: Phase) => towers({ ...themed, phase }, flat).map((t) => t.base);
    for (const phase of ['gather', 'cluster'] as const) expect(at(phase).every((p) => near(p, 'stack'))).toBe(true);
    for (const phase of ['vote', 'actions'] as const) expect(at(phase).every((p) => near(p, 'ridge'))).toBe(true);
  });

  test('a dozen themes still lay out with no two pads overlapping', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ id: `t${i}` as ThemeId, name: `t${i}` }));
    const bases = towers(view({ phase: 'cluster', themes: many }), flat).map((t) => t.base);
    for (const [i, a] of bases.entries()) {
      for (const b of bases.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(2 * PAD_RADIUS);
    }
  });
});

describe('pebbles', () => {
  const voting = view({
    phase: 'vote',
    themes: [
      { id: t1, name: 'one' },
      { id: t2, name: 'two' },
    ],
    cards: [card('a', 'well', t1), card('b', 'well', t2)],
  });
  const count = (list: readonly { theme: ThemeId }[], theme: ThemeId) => list.filter((p) => p.theme === theme).length;

  test('while voting is open only the viewer\'s own pebbles show, duplicates included', () => {
    const v = { ...voting, votes: { kind: 'open', mine: [t1, t1], spent: 0 } } as const;
    const { kind, list } = pebbles(v, towers(v, flat));
    expect(kind).toBe('open');
    expect([count(list, t1), count(list, t2)]).toEqual([2, 0]);
  });

  test('after close every tower carries its full tally, sitting on top of its stack', () => {
    const v = { ...voting, votes: { kind: 'closed', mine: [t1], spent: 0, tallies: { [t1]: 4, [t2]: 7 }, order: [t2, t1], agenda: { kind: 'clear', topics: [t2, t1] } } } as const;
    const built = towers(v, flat);
    const { kind, list } = pebbles(v, built);
    expect(kind).toBe('closed');
    expect([count(list, t1), count(list, t2)]).toEqual([4, 7]);
    for (const p of list) expect(p.y).toBeGreaterThan(built.find((t) => t.theme === p.theme)!.top);
  });
});

describe('brazier', () => {
  const now = 1_000_000;
  const v = view({ phase: 'vote', themes: [{ id: t1, name: 'one' }, { id: t2, name: 'two' }] });

  test('none without a topic, otherwise beside the topic\'s tower', () => {
    expect(brazier(v, towers(v, flat), now)).toBeNull();
    const lit = { ...v, topic: { theme: t2, endsAt: now + DEFAULT_RULES.topicMinutes * 60_000, durationMs: DEFAULT_RULES.topicMinutes * 60_000 } };
    const built = towers(lit, flat);
    const b = brazier(lit, built, now)!;
    const tower = built.find((t) => t.theme === t2)!;
    expect(b.theme).toBe(t2);
    expect(Math.hypot(b.x - tower.base.x, b.z - tower.base.z)).toBeLessThan(PAD_RADIUS + 1.5);
  });

  test('burns from full at the start of the timebox to empty at its end, extensions included', () => {
    const topic = (left: number, durationMs = 6 * 60_000) => ({ theme: t1, endsAt: now + left, durationMs });
    expect(burnFraction(topic(6 * 60_000), now)).toBe(1);
    expect(burnFraction(topic(3 * 60_000), now)).toBeCloseTo(0.5);
    expect(burnFraction(topic(0), now)).toBe(0);
    expect(burnFraction(topic(-5_000), now)).toBe(0);
    expect(burnFraction(topic(4 * 60_000, 8 * 60_000), now)).toBeCloseTo(0.5);
  });
});

describe('flags', () => {
  test('one flag per planted action around the summit; drafts get none', () => {
    const planted = (id: string): Action => ({
      id: id as ActionId,
      stage: 'planted',
      outcome: id,
      owner: me,
      due: '2026-11-01',
      link: '',
      from: null,
      ownerHint: '',
    dueHint: '',
      progress: 'not started',
    });
    const drafted: Action = { id: 'x' as ActionId, stage: 'draft', outcome: 'x', owner: null, due: null, link: '', from: null, ownerHint: '', dueHint: '' };
    const actions = [planted('a'), drafted, ...Array.from({ length: 10 }, (_, i) => planted(`p${i}`))];
    const out = flags(view({ phase: 'actions', actions }), flat);
    expect(out.map((f) => f.action)).toEqual(['a', ...Array.from({ length: 10 }, (_, i) => `p${i}`)]);
    for (const f of out) expect(Math.hypot(f.x - STOPS.summit.x, f.z - STOPS.summit.z)).toBeLessThanOrEqual(STOPS.summit.r);
    expect(new Set(out.map((f) => `${f.x.toFixed(2)},${f.z.toFixed(2)}`)).size).toBe(out.length);
  });
});

test('the beacon stands at the current phase\'s stop', () => {
  expect(beacon({ phase: 'context' })).toEqual({ stop: 'fire', x: STOPS.fire.x, z: STOPS.fire.z });
  expect(beacon({ phase: 'vote' }).stop).toBe('ridge');
});
