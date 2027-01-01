import { DEFAULT_MINUTES, DEFAULT_RULES } from '../../retro/plan';
import { describe, expect, test } from 'vitest';
import type { MyCard, PlayerView, PublicCard } from '../../retro/project';
import { FORMAT_IDS, formatOf, type ColumnId, type FormatId } from '../../retro/formats';
import { asInsight } from '../../retro/rules';
import type { Action, ActionId, Author, CardId, DraftId, HexColour, Initials, Phase, PlantedTodo, PlayerId, ThemeId } from '../../retro/types';
import look from '../../../art/island/look.json';
import fx from '../../../art/motion/fx.json';
import { trailStones } from '../ground/ground';
import { islandGround } from '../ground/island';
import { STOPS } from '../ground/stops';
import { ARRIVAL_SPREAD } from '../spawn';
import { CAVE, ridgeBenches } from './cave';
import { authorPlates, BLOCK_SIZE, beacon, brazier, burnFraction, COVER, flags, gatherBlocks, lanterns, monoliths, PAD_RADIUS, pebbles, towers } from './layout';
import { SIGN_COLLIDERS } from './topicSign';
import { FLAG_REACH, STONES } from './wrapUp';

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
    format: formatOf('classic'),
    formatOpen: false,
    mood: { kind: 'open', logged: 0, mine: null },
    health: { kind: 'off' },
    previous: [],
    pending: { well: 0, improve: 0, ask: 0 },
    pendingAt: null,
    myCards: [],
    cards: [],
    batches: 0,
    themes: [],
    votes: { kind: 'open', mine: [], spent: 0 },
    topic: null,
    discussed: [],
    topicNotes: {},
    confidence: { kind: 'open', answered: 0, mine: {} },
    rating: { kind: 'open', answered: 0, mine: null },
    hands: [],
    actions: [],
    nudgeDismissed: false,
    nextFacilitator: null,
    crystal: null,
    finish: null,
    authorsRevealed: false,
    ...over,
  };
}

const card = (id: string, column: ColumnId, theme: ThemeId | null = null): PublicCard => ({ id: id as CardId, column, text: id, theme });
const draft = (id: string, column: ColumnId): MyCard => ({ ref: { kind: 'draft', id: id as DraftId }, column, text: id });
const ownRevealed = (id: string, column: ColumnId): MyCard => ({ ref: { kind: 'revealed', id: id as CardId }, column, text: id });
const perColumn = <T extends { column: ColumnId }>(xs: readonly T[]) => ({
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

  test.each(FORMAT_IDS)('in %s every block lands nearest its own monolith, on dry ground, with no two in one spot', (id) => {
    const format = formatOf(id);
    const v = view({ format, pending: Object.fromEntries(format.columns.map((c) => [c.id, 9])) });
    const { faceDown } = gatherBlocks(v, islandGround.heightAt);
    expect(faceDown).toHaveLength(9 * format.columns.length);
    for (const b of faceDown) {
      const nearest = [...monoliths(format)].sort((m, n) => Math.hypot(m.x - b.x, m.z - b.z) - Math.hypot(n.x - b.x, n.z - b.z))[0];
      expect(nearest?.column.id).toBe(b.column);
      expect(islandGround.heightAt(b.x, b.z)).toBeGreaterThan(0.1);
      for (const other of faceDown) if (other !== b) expect(Math.hypot(b.x - other.x, b.z - other.z)).toBeGreaterThan(BLOCK_SIZE);
    }
  });
});

describe('monoliths', () => {
  const at = (id: FormatId) => monoliths(formatOf(id));

  test('three columns stand where they stood before formats', () => {
    const old = [
      { x: -9.33, z: 3.07, yaw: -0.62, height: 8 },
      { x: -0.27, z: 9.16, yaw: -0.87, height: 9 },
      { x: 4.21, z: 19.13, yaw: -1.12, height: 7.5 },
    ];
    at('classic').forEach((m, i) => {
      for (const key of ['x', 'z', 'yaw', 'height'] as const) expect(m[key], `${m.column.id} ${key}`).toBeCloseTo(old[i]![key], 1);
    });
  });

  test.each(FORMAT_IDS)('%s has one per column, in order, on dry ground and clear of each other', (id) => {
    const stones = at(id);
    expect(stones.map((m) => m.column)).toEqual(formatOf(id).columns);
    for (const m of stones) {
      expect(islandGround.heightAt(m.x, m.z)).toBeGreaterThan(0.1);
      for (const other of stones) if (other !== m) expect(Math.hypot(m.x - other.x, m.z - other.z)).toBeGreaterThan(5);
    }
  });
});

describe('authorPlates', () => {
  const by = (initials: string, colour: string): Author => ({ initials: initials as Initials, colour: colour as HexColour });
  const jmSky = by('JM', '#A9D8F5');
  const jmMint = by('JM', '#A8E6C4');
  const an = by('AN', '#F4A6A6');
  const signed = (id: string, column: ColumnId, author: Author): PublicCard => ({ ...card(id, column), author });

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
    const list = pebbles(v, towers(v, flat));
    expect([count(list, t1), count(list, t2)]).toEqual([2, 0]);
  });

  test('after close every tower carries its full tally, sitting on top of its stack', () => {
    const v = { ...voting, votes: { kind: 'closed', mine: [t1], spent: 0, tallies: { [t1]: 4, [t2]: 7 }, order: [t2, t1], agenda: { kind: 'clear', topics: [t2, t1] } } } as const;
    const built = towers(v, flat);
    const list = pebbles(v, built);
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

const planted = (id: string, kind: 'action' | 'experiment' = 'action'): Action => ({
  id: id as ActionId,
  kind,
  stage: 'planted',
  outcome: id,
  owner: { kind: 'player', id: me },
  due: { kind: 'date', date: '2026-11-01' },
  link: '',
  from: null,
  dueHint: '',
  progress: 'not started',
});
const insight = (id: string, stage: Action['stage'] = 'planted'): Action => asInsight({ id: id as ActionId, stage, outcome: id, link: '', from: null });
const many = (n: number, make: (id: string) => Action) => Array.from({ length: n }, (_, i) => make(`o${i}`));

describe('flags', () => {
  test('one flag per action around the summit, a draft furled in the same ring', () => {
    const drafted: Action = { id: 'x' as ActionId, kind: 'action', stage: 'draft', outcome: 'x', owner: { kind: 'none' }, due: { kind: 'none' }, link: '', from: null, dueHint: '' };
    const actions = [planted('a'), drafted, ...Array.from({ length: 10 }, (_, i) => planted(`p${i}`))];
    const out = flags(view({ phase: 'actions', actions }), flat);
    expect(out.map((f) => f.action)).toEqual(['a', 'x', ...Array.from({ length: 10 }, (_, i) => `p${i}`)]);
    for (const f of out) expect(Math.hypot(f.x - STOPS.summit.x, f.z - STOPS.summit.z)).toBeLessThanOrEqual(STOPS.summit.r);
    expect(new Set(out.map((f) => `${f.x.toFixed(2)},${f.z.toFixed(2)}`)).size).toBe(out.length);
  });

  test('a draft is furled, whatever its kind and whether or not it has text, and keeps its spot when it is planted', () => {
    const draft = (id: string, kind: 'action' | 'experiment', outcome = id): Action => {
      const { progress: _p, ...rest } = planted(id, kind) as PlantedTodo;
      return { ...rest, stage: 'draft', outcome };
    };
    const before = flags({ actions: [planted('a'), draft('b', 'action'), draft('c', 'experiment', ''), insight('i', 'draft'), planted('d')] }, flat);
    expect(before.map((f) => [f.action, f.kind, f.furled])).toEqual([['a', 'action', false], ['b', 'action', true], ['c', 'experiment', true], ['d', 'action', false]]);
    const after = flags({ actions: ['a', 'b', 'c', 'd'].map((id) => planted(id, id === 'c' ? 'experiment' : 'action')) }, flat);
    expect(after).toEqual(before.map((f) => ({ ...f, furled: false })));
  });

  test('an experiment plants a flag of its own kind, and an insight takes no flag and leaves no gap', () => {
    const out = flags({ actions: [planted('a'), insight('i'), planted('e', 'experiment')] }, flat);
    expect(out.map((f) => [f.action, f.kind])).toEqual([['a', 'action'], ['e', 'experiment']]);
    expect(out).toEqual(flags({ actions: [planted('a'), planted('e', 'experiment')] }, flat));
  });
});

describe('lanterns', () => {
  // The most outcomes a retro is designed to hold.
  const MOST = 24;
  const { stone } = look.stations.summit.lantern;
  const RADIUS = Math.max(...stone.flatMap(([top, bottom]) => [top!, bottom!]));
  const { heightAt } = islandGround;
  const lit = lanterns({ actions: many(MOST, insight) }, heightAt);
  const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
  const summit = STOPS.summit;

  test('one per planted insight; drafts and the other kinds get none', () => {
    const out = lanterns({ actions: [insight('i'), insight('d', 'draft'), planted('a'), planted('e', 'experiment'), insight('j')] }, heightAt);
    expect(out.map((l) => l.action)).toEqual(['i', 'j']);
  });

  test('a new insight never moves a lantern already lit', () => {
    expect(lanterns({ actions: many(5, insight) }, heightAt)).toEqual(lit.slice(0, 5));
  });

  test('at the most insights none stands on or at the edge of a stepping stone, nor in the walk between them', () => {
    const stones = trailStones(islandGround.trail);
    for (const l of lit) {
      expect(Math.min(...stones.map((s) => gap(l, s) - s.radius - RADIUS))).toBeGreaterThan(0.4);
      expect(Math.min(...islandGround.trail.map((p) => gap(l, p) - RADIUS))).toBeGreaterThan(1.5);
    }
  });

  test('at the most insights every spot to vote at 16 flags, and the way between them, stays clear', () => {
    const poles = flags({ actions: many(16, (id) => planted(id)) }, heightAt);
    for (const l of lit) expect(Math.min(...poles.map((f) => gap(l, f)))).toBeGreaterThan(FLAG_REACH + RADIUS);
    for (const l of lit) expect(gap(l, summit) - RADIUS).toBeGreaterThan(Math.max(...poles.map((f) => gap(f, summit))) + FLAG_REACH);
  });

  test('no lantern touches a rating stone, a third ring of flags, the cairn, the compass or another lantern', () => {
    const third = flags({ actions: many(MOST, (id) => planted(id)) }, heightAt);
    const props = [[3.6, -4.8], [-4.8, -3.6]].map(([x, z]) => ({ x: summit.x + x!, z: summit.z + z! }));
    lit.forEach((l, i) => {
      for (const s of STONES) expect(gap(l, s)).toBeGreaterThan(RADIUS + look.stations.summit.stones.radius + 0.3);
      for (const f of third) expect(gap(l, f)).toBeGreaterThan(RADIUS + 0.3);
      for (const p of props) expect(gap(l, p)).toBeGreaterThan(RADIUS + 1);
      for (const m of lit.slice(i + 1)) expect(gap(l, m)).toBeGreaterThan(2 * RADIUS);
    });
  });
});

test('the beacon stands at the current phase\'s stop', () => {
  expect(beacon({ phase: 'context' })).toEqual({ stop: 'fire', x: STOPS.fire.x, z: STOPS.fire.z });
  expect(beacon({ phase: 'vote' }).stop).toBe('ridge');
});

describe('where the tally cover stands', () => {
  const { pad, profile } = fx.tallyCover;
  const foot = profile[0]![0] as number;
  const away = (p: { x: number; z: number }) => Math.hypot(p.x - COVER.x, p.z - COVER.z);

  test('its pad is clear of twenty towers, their braziers, the benches, the cave and the sign', () => {
    const themes = Array.from({ length: 20 }, (_, i) => ({ id: `t${i}` as ThemeId, name: `t${i}` }));
    for (const { base } of towers({ phase: 'vote', cards: [], themes }, flat)) {
      expect(away(base)).toBeGreaterThan(pad.radius + PAD_RADIUS);
      expect(away({ x: base.x, z: base.z + PAD_RADIUS + 1 })).toBeGreaterThan(pad.radius + 1);
    }
    for (const b of ridgeBenches()) expect(away(b)).toBeGreaterThan(pad.radius + 1.7);
    for (const c of [CAVE, ...SIGN_COLLIDERS]) expect(away(c)).toBeGreaterThan(pad.radius + c.r);
  });

  test('nobody arriving at the ridge lands inside it, and its pad lies flat', () => {
    expect(away(STOPS.ridge)).toBeGreaterThan(ARRIVAL_SPREAD + foot);
    const level = islandGround.heightAt(COVER.x, COVER.z);
    for (let a = 0; a < 12; a++) {
      const edge = islandGround.heightAt(COVER.x + Math.cos((a * Math.PI) / 6) * pad.radius, COVER.z + Math.sin((a * Math.PI) / 6) * pad.radius);
      expect(Math.abs(edge - level)).toBeLessThan(pad.height);
    }
  });
});
