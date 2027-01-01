import { describe, expect, test } from 'vitest';
import { flagsPerRow, terraces, unplanted } from './layout';

describe('terraces', () => {
  test('fills one terrace before starting the next, and drops none of 24 flags', () => {
    for (const width of [358, 696, 1360]) {
      const perRow = flagsPerRow(width);
      const rows = terraces(24, width).map((t) => t.row);
      expect(rows).toEqual(Array.from({ length: 24 }, (_, i) => Math.floor(i / perRow)));
    }
    expect([358, 696, 1360].map(flagsPerRow)).toEqual([2, 3, 5]);
  });

  test('a flag keeps its stem when others are added after it or the screen changes', () => {
    const stems = terraces(24, 1360).map((t) => t.stem);
    expect(terraces(3, 1360).map((t) => t.stem)).toEqual(stems.slice(0, 3));
    expect(terraces(24, 358).map((t) => t.stem)).toEqual(stems);
    expect(new Set(stems).size).toBeGreaterThan(1);
  });

  test('no flags, or a width not measured yet, still answers', () => {
    expect(terraces(0, 1360)).toEqual([]);
    expect(terraces(1, 0)).toHaveLength(1);
  });
});

describe('unplanted', () => {
  test('nothing typed leaves nothing behind', () => {
    expect(unplanted('  ', [])).toEqual([]);
  });

  test('keeps the capture text and each open edit apart, with what changed on the form', () => {
    expect(unplanted(' Book a demo ', [{ outcome: 'Write the runbook', details: ['Sam', 'https://example.com'] }, { outcome: 'Pair more', details: [] }])).toEqual([
      'Book a demo',
      'Write the runbook (Sam, https://example.com)',
      'Pair more',
    ]);
    expect(unplanted('', [{ outcome: '', details: ['Sam'] }])).toEqual(['(Sam)']);
  });
});
