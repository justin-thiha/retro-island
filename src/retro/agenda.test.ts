import { describe, expect, test } from 'vitest';
import { agenda as agendaFor, mayStart, rank, tallies, tieRule } from './agenda';
import type { Pebbles, PlayerId, Theme, ThemeId } from './types';

const ids = 'abcdefgh'.split('') as ThemeId[];
const themes: Theme[] = ids.map((id) => ({ id, name: id.toUpperCase() }));
const [a, b, c, d, e, f, g] = ids as [ThemeId, ThemeId, ThemeId, ThemeId, ThemeId, ThemeId, ThemeId];

/** Today's three topics. */
const agenda = (t: readonly Theme[], c: Readonly<Record<ThemeId, number>>) => agendaFor(t, c, 3);

const count = (spec: Partial<Record<string, number>>): Record<ThemeId, number> =>
  Object.fromEntries(ids.map((id) => [id, spec[id] ?? 0]));

describe('tallies and rank', () => {
  test('count every pebble, duplicates included, ignoring unknown themes', () => {
    const votes = {
      ['p1' as PlayerId]: [a, a, b] as Pebbles,
      ['p2' as PlayerId]: [b, 'gone' as ThemeId] as Pebbles,
    };
    expect(tallies(themes.slice(0, 3), votes)).toEqual({ [a]: 2, [b]: 2, [c]: 0 });
  });

  test('rank breaks ties by creation order, not by id', () => {
    const reversed = [...themes].reverse();
    expect(rank(reversed, count({ a: 1, g: 1, d: 2 })).slice(0, 3)).toEqual([d, g, a]);
  });
});

describe('agenda', () => {
  test('no tie at third place takes the top three', () => {
    expect(agenda(themes, count({ a: 1, b: 5, c: 4, d: 3, e: 2 }))).toEqual({ kind: 'clear', topics: [b, c, d] });
  });

  test('fewer than three voted themes are all on the agenda, zero votes never', () => {
    expect(agenda(themes, count({ c: 1, a: 2 }))).toEqual({ kind: 'clear', topics: [a, c] });
    expect(agenda(themes, count({}))).toEqual({ kind: 'clear', topics: [] });
  });

  test('exactly three voted themes need no tie rule', () => {
    expect(agenda(themes, count({ a: 1, b: 1, c: 1 }))).toEqual({ kind: 'clear', topics: [a, b, c] });
  });

  test('a tie for third that makes exactly five topics includes them all, in creation order', () => {
    const r = agenda(themes, count({ a: 1, b: 4, c: 1, d: 3, e: 1 }));
    expect(r).toEqual({ kind: 'clear', topics: [b, d, a, c, e] });
  });

  test('a tie for third that would make six topics leaves the pick to the facilitator', () => {
    const r = agenda(themes, count({ a: 1, b: 4, c: 1, d: 3, e: 1, f: 1 }));
    expect(r).toEqual({ kind: 'pick', sure: [b, d], tied: [a, c, e, f], slots: 1 });
  });

  test('a tie at the very top can still force a pick', () => {
    const r = agenda(themes, count({ a: 2, b: 2, c: 2, d: 2, e: 2, f: 2 }));
    expect(r).toEqual({ kind: 'pick', sure: [], tied: [a, b, c, d, e, f], slots: 3 });
  });

  test('the rule text names both branches and carries no dash', () => {
    const rule = tieRule({ topics: 3 });
    expect(rule).toBe(
      'The top three themes by votes are discussed. If themes tie for third place and including them all makes five topics or fewer, they are all discussed; otherwise the facilitator picks among the tied themes.',
    );
    expect(rule).not.toMatch(/[\u2012-\u2015-]/);
  });

  test('the rule text follows the topic count', () => {
    expect(tieRule({ topics: 1 })).toMatch(/^The top theme by votes is discussed\. If themes tie for first place and including them all makes three topics/);
    expect(tieRule({ topics: 5 })).toMatch(/top five themes .* fifth place .* seven topics or fewer/);
  });
});

describe('agenda with other topic counts', () => {
  test('two topics: a tie for second within four topics takes them all', () => {
    expect(agendaFor(themes, count({ a: 3, b: 1, c: 1, d: 1 }), 2)).toEqual({ kind: 'clear', topics: [a, b, c, d] });
  });

  test('two topics: a tie for second past four topics is a pick of one slot', () => {
    expect(agendaFor(themes, count({ a: 3, b: 1, c: 1, d: 1, e: 1 }), 2)).toEqual({ kind: 'pick', sure: [a], tied: [b, c, d, e], slots: 1 });
  });

  test('five topics take the top five', () => {
    expect(agendaFor(themes, count({ a: 6, b: 5, c: 4, d: 3, e: 2, f: 1 }), 5)).toEqual({ kind: 'clear', topics: [a, b, c, d, e] });
  });
});

describe('mayStart', () => {
  const pick = agenda(themes, count({ a: 1, b: 4, c: 1, d: 3, e: 1, f: 1, g: 1 }));

  test('clear allows exactly the agenda', () => {
    const clear = agenda(themes, count({ a: 1, b: 2 }));
    expect([a, b, c].map((t) => mayStart(clear, t, []))).toEqual([true, true, false]);
  });

  test('pick allows sure themes always and tied themes up to the slots', () => {
    expect(mayStart(pick, b, [b, d, a])).toBe(true);
    expect(mayStart(pick, a, [])).toBe(true);
    expect(mayStart(pick, c, [a])).toBe(false);
    expect(mayStart(pick, a, [a, b])).toBe(true);
  });
});
