import { describe, expect, test } from 'vitest';
import { project } from '../../../retro/project';
import { reduce } from '../../../retro/reduce';
import { A, C, F, add, as, clustered, play, testCtx } from '../../../retro/testkit';
import type { CardId, RetroState, ThemeId } from '../../../retro/types';
import { clusterGroups, defaultThemeName, dropEvent, flights, holdTargets, isletScale, themeForKey, type DropTarget } from './cluster';

/** clustered() plus two loose cards, "cyd one" and "cyd two". First holds ana one and ben one; Second ana two and ben two. */
function board() {
  const ctx = testCtx(3);
  const { s: c, t1, t2 } = clustered(ctx);
  const s = play(c, ctx, add(C, 'cyd one'), add(C, 'cyd two'), [as(F), { type: 'cards/reveal', force: true }]);
  const card = (text: string): CardId => s.revealed.find((r) => r.text === text)!.id;
  const view = project(s, A);
  const drop = (text: string, target: DropTarget) => dropEvent(view, card(text), target);
  /** Applies the drop through the reducer and returns the card's theme name afterwards. */
  const land = (text: string, target: DropTarget) => {
    const event = drop(text, target);
    if (event === null) throw new Error('no event');
    const r = reduce(s, event, as(C), ctx);
    if (!r.ok) throw new Error(r.error.code);
    return themeName(r.value, card(text));
  };
  return { s, view, card, drop, land, t1, t2 };
}

function themeName(s: RetroState, card: CardId): string | null {
  const theme = s.revealed.find((c) => c.id === card)?.theme;
  return s.themes.find((t) => t.id === theme)?.name ?? null;
}

describe('dropEvent', () => {
  test('a loose card onto a loose card makes a new theme of both', () => {
    const b = board();
    const event = b.drop('cyd two', { kind: 'card', id: b.card('cyd one') });
    expect(event).toEqual({ type: 'theme/create', name: 'Theme 3', cards: [b.card('cyd one'), b.card('cyd two')] });
    expect(b.land('cyd two', { kind: 'card', id: b.card('cyd one') })).toBe('Theme 3');
  });

  test('a card onto a themed card joins that card theme', () => {
    const b = board();
    expect(b.drop('cyd one', { kind: 'card', id: b.card('ben two') })).toEqual({ type: 'card/assign', card: b.card('cyd one'), theme: b.t2 });
    expect(b.land('ana one', { kind: 'card', id: b.card('ben two') })).toBe('Second');
  });

  test('a card onto a theme box joins it; onto the loose area leaves its theme', () => {
    const b = board();
    expect(b.land('cyd one', { kind: 'theme', id: b.t1 })).toBe('First');
    expect(b.drop('ana one', { kind: 'loose' })).toEqual({ type: 'card/assign', card: b.card('ana one'), theme: null });
    expect(b.land('ana one', { kind: 'loose' })).toBeNull();
  });

  test('a lone loose card becomes a theme of its own, so it can be voted on', () => {
    const b = board();
    expect(b.drop('cyd one', { kind: 'new' })).toEqual({ type: 'theme/create', name: 'Theme 3', cards: [b.card('cyd one')] });
    expect(b.land('cyd one', { kind: 'new' })).toBe('Theme 3');
  });

  test('a drop that changes nothing sends nothing', () => {
    const b = board();
    expect(b.drop('ana one', { kind: 'card', id: b.card('ana one') })).toBeNull();
    expect(b.drop('ana one', { kind: 'card', id: b.card('ben one') })).toBeNull();
    expect(b.drop('ana one', { kind: 'theme', id: b.t1 })).toBeNull();
    expect(b.drop('cyd one', { kind: 'loose' })).toBeNull();
    expect(b.drop('cyd one', { kind: 'theme', id: 'gonegonegone' as ThemeId })).toBeNull();
    expect(dropEvent(b.view, 'gonegonegone' as CardId, { kind: 'loose' })).toBeNull();
  });

  test('the default name skips a name already taken and stays within the name limit', () => {
    const b = board();
    const view = { ...b.view, themes: [{ id: b.t1, name: 'Theme 3' }, { id: b.t2, name: 'Theme 4' }] };
    expect(defaultThemeName(view)).toBe('Theme 5');
  });
});

describe('holdTargets', () => {
  test('a themed card offers the other themes, the beach, a theme of its own, and a pair with each loose card', () => {
    const b = board();
    const labels = holdTargets(b.view, b.card('ana one')).map((o) => o.label);
    expect(labels.slice(0, 3)).toEqual(['Put the card in Second', 'Back to beach', 'New theme']);
    expect(labels.slice(3).sort()).toEqual(['Pair with this: cyd one', 'Pair with this: cyd two']);
  });

  test('a loose card offers every theme, a theme of its own and a pair with each other loose card, but not the beach', () => {
    const b = board();
    expect(holdTargets(b.view, b.card('cyd one')).map((o) => o.label)).toEqual([
      'Put the card in First',
      'Put the card in Second',
      'New theme',
      'Pair with this: cyd two',
    ]);
  });

  test('a card already alone in its theme is not offered a theme of its own', () => {
    const b = board();
    const r = reduce(b.s, { type: 'card/assign', card: b.card('ben one'), theme: null }, as(C), testCtx(9));
    if (!r.ok) throw new Error(r.error.code);
    const view = project(r.value, A);
    expect(holdTargets(view, b.card('ana one')).map((o) => o.label)).not.toContain('New theme');
    expect(dropEvent(view, b.card('ana one'), { kind: 'new' })).toBeNull();
  });

  test('every option is a move dropEvent turns into an event', () => {
    const b = board();
    for (const text of ['ana one', 'cyd one']) {
      for (const o of holdTargets(b.view, b.card(text))) {
        expect(dropEvent(b.view, b.card(text), o.target), `${text}: ${o.label}`).not.toBeNull();
      }
    }
  });

  test('a card that has gone has nowhere to go', () => {
    expect(holdTargets(board().view, 'gonegonegone' as CardId)).toEqual([]);
  });
});

describe('themeForKey', () => {
  const view = { ...board().view, themes: Array.from({ length: 10 }, (_, i) => ({ id: `t${i + 1}` as ThemeId, name: `n${i + 1}` })) };

  test('1 to 9 are the first nine themes, and the tenth has no key', () => {
    expect([...'123456789'].map((k) => themeForKey(view, k))).toEqual(view.themes.slice(0, 9).map((t) => t.id));
    for (const key of ['0', '10', 'n', 'F1', '', ' ']) expect(themeForKey(view, key), key).toBeNull();
  });

  test('a number past the last theme means nothing', () => {
    expect(themeForKey(board().view, '3')).toBeNull();
  });
});

describe('isletScale', () => {
  test('grows up to five cards and is flat after that', () => {
    const scales = [1, 2, 3, 4, 5].map(isletScale);
    expect(scales).toEqual([...new Set(scales)].sort());
    expect(isletScale(5)).toBe(1);
    expect(isletScale(60)).toBe(1);
  });
});

describe('flights', () => {
  test('names each card whose theme changed, with where it was and where it is', () => {
    const b = board();
    const moved = b.view.cards.map((c) => (c.text === 'cyd one' ? { ...c, theme: b.t1 } : c.text === 'ana two' ? { ...c, theme: null } : c));
    const found = flights(b.view, { ...b.view, cards: moved });
    expect(found).toHaveLength(2);
    expect(found).toContainEqual({ card: b.card('cyd one'), from: null, to: b.t1 });
    expect(found).toContainEqual({ card: b.card('ana two'), from: b.t2, to: null });
  });

  test('a card that has just appeared or gone does not fly', () => {
    const b = board();
    const fewer = { ...b.view, cards: b.view.cards.slice(1) };
    expect(flights(fewer, b.view)).toEqual([]);
    expect(flights(b.view, fewer)).toEqual([]);
  });

  test('six at once fly, and seven do not', () => {
    const b = board();
    const cards = Array.from({ length: 7 }, (_, i) => ({ ...b.view.cards[0]!, id: `c${i}` as CardId, theme: null }));
    const move = (n: number) => ({ ...b.view, cards: cards.map((c, i) => (i < n ? { ...c, theme: b.t1 } : c)) });
    expect(flights({ ...b.view, cards }, move(6))).toHaveLength(6);
    expect(flights({ ...b.view, cards }, move(7))).toEqual([]);
  });
});

describe('clusterGroups', () => {
  test('lists themes in creation order with their cards, then the loose cards', () => {
    const b = board();
    const g = clusterGroups(b.view);
    expect(g.themes.map((t) => [t.name, t.cards.map((c) => c.text).sort()])).toEqual([
      ['First', ['ana one', 'ben one']],
      ['Second', ['ana two', 'ben two']],
    ]);
    expect(g.loose.map((c) => c.text).sort()).toEqual(['cyd one', 'cyd two']);
  });
});
