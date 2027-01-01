import { describe, expect, test } from 'vitest';
import look from '../../art/island/look.json';
import { columnOf, emptyCounts, FORMAT_IDS, FORMATS, formatOf } from './formats';
import { initialState } from './initial';

describe('formats', () => {
  test.each(FORMAT_IDS)('%s has three to five columns, each with its own id, label and colour', (id) => {
    const { columns } = formatOf(id);
    expect(columns.length).toBeGreaterThanOrEqual(3);
    expect(columns.length).toBeLessThanOrEqual(5);
    for (const key of ['id', 'label', 'question', 'colour'] as const) expect(new Set(columns.map((c) => c[key])).size, key).toBe(columns.length);
    for (const c of columns) expect(look.palette).toHaveProperty(look.columns[c.colour].role);
    expect(JSON.stringify(FORMATS[id])).not.toMatch(/[‒-―]/);
  });

  test('a new room is classic, with the column ids rooms had before formats', () => {
    expect(initialState().format).toEqual(formatOf('classic'));
    expect(formatOf('classic').columns.map((c) => c.id)).toEqual(['well', 'improve', 'ask']);
  });

  test('counts start with every column of the format and no other', () => {
    expect(emptyCounts(formatOf('sailboat'))).toEqual({ wind: 0, anchor: 0, rocks: 0, island: 0 });
  });

  test('a column is read from the format it is in, so a shared id keeps each format\'s colour', () => {
    expect(columnOf(formatOf('startStopContinue'), 'start').colour).toBe('green');
    expect(columnOf(formatOf('starfish'), 'start').colour).toBe('plum');
    expect(() => columnOf(formatOf('classic'), 'wind')).toThrow('classic has no column wind');
  });
});
