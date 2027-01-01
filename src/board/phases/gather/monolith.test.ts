import { describe, expect, test } from 'vitest';
import motion from '../../../../art/motion/motion.json';
import { FORMATS, type ColumnId } from '../../../retro/formats';
import type { MyCard } from '../../../retro/project';
import type { CardId } from '../../../retro/types';
import { blocksDrawn, monolithColumns, revealPlan, settleEdits, type OpenEdits } from './monolith';

const card = (id: string, column: ColumnId) => ({ id: id as CardId, column });

describe('monolithColumns', () => {
  // The scene is the window less the board's 40 px of margin and border.
  test.each([
    [3, 1360, 3],
    [4, 1360, 4],
    [5, 1360, 5],
    [3, 688, 3],
    [4, 688, 4],
    [3, 560, 3],
  ])('%i stones at %i px stand in one row', (count, width, perRow) => {
    expect(monolithColumns(count, width)).toBe(perRow);
  });

  test('stones that would be too thin wrap into even rows', () => {
    expect(monolithColumns(5, 688)).toBe(3);
    expect(monolithColumns(4, 600)).toBe(2);
  });

  test.each([3, 4, 5])('%i stones stack on a phone', (count) => {
    expect(monolithColumns(count, 350)).toBe(1);
    expect(monolithColumns(count, 559)).toBe(1);
  });
});

test('blocksDrawn follows the count up to a cap', () => {
  expect([0, 1, 13].map(blocksDrawn)).toEqual([0, 1, 13]);
  expect(blocksDrawn(500)).toBe(blocksDrawn(200));
  expect(blocksDrawn(500)).toBeLessThan(50);
});

describe('revealPlan', () => {
  const { gapMs, maxTotalMs, flipMs } = motion.reveal;

  test.each(['classic', 'sailboat', 'starfish'] as const)('%s: columns in board order, cards in the order sent', (format) => {
    const { columns } = FORMATS[format];
    // Sent in an order that is neither the columns' nor the ids'.
    const cards = ['b', 'a'].flatMap((id) => [...columns].reverse().map((c) => card(`${id}-${c.id}`, c.id)));
    const plan = revealPlan(cards, columns, motion.reveal);
    expect(plan.map((p) => p.id)).toEqual(columns.flatMap((c) => [`b-${c.id}`, `a-${c.id}`]));
    expect(plan.map((p) => p.delayMs)).toEqual(plan.map((_, i) => i * gapMs));
  });

  test('a big batch shares one smaller gap and still ends within the cap', () => {
    const plan = revealPlan(Array.from({ length: 41 }, (_, i) => card(`c${i}`, 'well')), FORMATS.classic.columns, motion.reveal);
    const gaps = plan.slice(1).map((p, i) => p.delayMs - plan[i]!.delayMs);
    expect(gaps[0]).toBeLessThan(gapMs);
    for (const gap of gaps) expect(gap).toBeCloseTo(gaps[0]!);
    expect(plan.at(-1)!.delayMs + flipMs).toBeCloseTo(maxTotalMs);
  });

  test('one card flips at once, and no cards make no plan', () => {
    expect(revealPlan([card('x', 'ask')], FORMATS.classic.columns, motion.reveal)).toEqual([{ id: 'x', delayMs: 0 }]);
    expect(revealPlan([], FORMATS.classic.columns, motion.reveal)).toEqual([]);
  });
});

test('settleEdits keeps the editors whose card is still held and hands back only text that was never saved', () => {
  const draft = (id: string, text: string) => ({ ref: { kind: 'draft', id }, column: 'well', text }) as unknown as MyCard;
  const edits: OpenEdits = new Map([
    ['held', { column: 'well', text: 'still typing' }],
    ['changed', { column: 'ask', text: 'half a thought' }],
    ['untouched', { column: 'ask', text: 'as saved' }],
    ['blank', { column: 'ask', text: '  ' }],
  ]);
  const before = [draft('held', 'saved'), draft('changed', 'a thought'), draft('untouched', 'as saved'), draft('blank', 'saved')];
  const { open, lost } = settleEdits(edits, before, [before[0]!]);
  expect([...open.keys()]).toEqual(['held']);
  expect(lost).toEqual([{ id: 'changed', column: 'ask', text: 'half a thought' }]);
});
