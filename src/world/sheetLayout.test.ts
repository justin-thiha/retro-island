import { describe, expect, test } from 'vitest';
import { parseInline, parseNotes } from './notesMarkdown';
import { columnWidths, layoutNotes, MAX_PAGES, PAGE, wrapInline, type Measure, type Op } from './sheetLayout';

/** Every character half an em wide, bold or not. */
const mono: Measure = (text, font) => text.length * font.size * 0.5;

const texts = (ops: readonly Op[]) => ops.filter((o): o is Extract<Op, { kind: 'text' }> => o.kind === 'text');
const words = (s: string) => s.replace(/\s+/g, '');

const SAMPLE = [
  '# Retro notes',
  '',
  'Date: 2026-10-07',
  '',
  '## Mood',
  '',
  '- Flat: 1',
  '',
  '### Release flow (2 votes)',
  '',
  '- To improve: Deploys took an hour',
  '',
  '## Discussed',
  '',
  '1. Release flow',
  '   - Note: Split the deploy job',
  '',
  '## Actions',
  '',
  '| Outcome | Owner | Due | Link | Status |',
  '| --- | --- | --- | --- | --- |',
  '| Cut deploys \\| to ten minutes | Cyd | 2026-10-28 | https://example.com/a\\|b | not started |',
  '',
].join('\n');

describe('wrapInline', () => {
  test('wraps on words, keeps weights apart and splits a word longer than the line', () => {
    const lines = wrapInline(parseInline('ab **cd** ef ghijklmnop'), 5, 2, mono);
    expect(lines.map((l) => l.map((s) => [s.text, s.bold]))).toEqual([
      [
        ['ab', false],
        [' cd', true],
      ],
      [['ef', false]],
      [['ghijk', false]],
      [['lmnop', false]],
    ]);
    expect(lines[0]![1]!.x).toBe(2);
  });

  test('never splits a character in two', () => {
    const lines = wrapInline(parseInline('😀😀😀😀😀'), 5, 2, mono);
    expect(lines.map((l) => l.map((s) => s.text).join(''))).toEqual(['😀😀', '😀😀', '😀']);
  });
});

describe('columnWidths', () => {
  test('fills the width in proportion when the columns fit', () => {
    expect(columnWidths([100, 300], 800)).toEqual([200, 600]);
  });

  test('short columns keep their width and the long ones share what is left', () => {
    expect(columnWidths([50, 1000, 60, 2000], 500)).toEqual([50, 195, 60, 195]);
  });
});

describe('layoutNotes', () => {
  test('draws every piece of the notes once, in order, without the Markdown syntax', () => {
    const layout = layoutNotes(parseNotes(SAMPLE), mono);
    expect(layout.pages).toBe(1);
    expect(layout.scale).toBe(1);
    expect(words(layout.drawn.join(''))).toBe(
      words(
        'Retro notes Date: 2026-10-07 Mood • Flat: 1 Release flow (2 votes) • To improve: Deploys took an hour Discussed 1. Release flow • Note: Split the deploy job Actions ' +
          'Outcome Owner Due Link Status Cut deploys | to ten minutes Cyd 2026-10-28 https://example.com/a|b not started',
      ),
    );
  });

  test('headings shrink by level and are bold; body text is regular; the table header is bold and shaded', () => {
    const ops = layoutNotes(parseNotes(SAMPLE), mono).ops;
    const size = (t: string) => texts(ops).find((o) => o.text === t)!.font;
    expect(size('Retro notes')).toEqual({ size: 64, bold: true });
    expect(size('Mood').size).toBeLessThan(64);
    expect(size('Release flow (2 votes)').size).toBeLessThan(size('Mood').size);
    expect(size('Date: 2026-10-07')).toEqual({ size: 30, bold: false });
    expect(size('Outcome').bold).toBe(true);
    expect(size('Cyd').bold).toBe(false);
    expect(ops.filter((o) => o.kind === 'shade')).toHaveLength(1);
  });

  test('list text is indented past its marker, and the table cells sit in ruled columns', () => {
    const ops = texts(layoutNotes(parseNotes(SAMPLE), mono).ops);
    const at = (t: string) => ops.find((o) => o.text === t)!;
    expect(at('•').x).toBeGreaterThan(PAGE.margin);
    expect(at('Flat: 1').x).toBeGreaterThan(at('•').x);
    expect(at('1.').x).toBe(at('•').x);
    expect(at('Release flow').x).toBeGreaterThan(at('1.').x + mono('1.', at('1.').font));
    const header = ['Outcome', 'Owner', 'Due', 'Link', 'Status'].map(at);
    expect(new Set(header.map((o) => o.y)).size).toBe(1);
    for (let i = 1; i < header.length; i++) expect(header[i]!.x).toBeGreaterThan(header[i - 1]!.x);
    expect(at('Cyd').x).toBe(at('Owner').x);
    expect(at('Cyd').y).toBeGreaterThan(at('Owner').y);
  });

  test('nothing is drawn outside its page', () => {
    const long = `# Retro notes\n\n${Array.from({ length: 120 }, (_, i) => `- card ${i} with a few more words to wrap around the line`).join('\n')}\n`;
    const layout = layoutNotes(parseNotes(long), mono);
    for (const o of texts(layout.ops)) {
      expect(o.x).toBeGreaterThanOrEqual(PAGE.margin - 1);
      expect(o.x + mono(o.text, o.font)).toBeLessThanOrEqual(PAGE.width - PAGE.margin + 1);
      expect(o.y).toBeLessThanOrEqual(PAGE.height);
      expect(o.page).toBeLessThan(layout.pages);
    }
  });

  test('long notes run onto more pages, numbered, and past MAX_PAGES the type shrinks to fit', () => {
    const notes = (n: number) => `# Retro notes\n\n${Array.from({ length: n }, (_, i) => `- card ${i}`).join('\n')}\n`;
    const two = layoutNotes(parseNotes(notes(60)), mono);
    expect(two.pages).toBe(2);
    expect(two.scale).toBe(1);
    expect(texts(two.ops).filter((o) => o.echo).map((o) => o.text)).toEqual(['1 / 2', '2 / 2']);
    const many = layoutNotes(parseNotes(notes(200)), mono);
    expect(many.pages).toBeLessThanOrEqual(MAX_PAGES);
    expect(many.scale).toBeLessThan(1);
    expect(many.drawn.filter((t) => t.startsWith('card'))).toHaveLength(200);
  });

  test('a table that crosses a page repeats its header there, outside the drawn notes', () => {
    const rows = Array.from({ length: 40 }, (_, i) => `| row ${i} | x |`).join('\n');
    const layout = layoutNotes(parseNotes(`| Outcome | Owner |\n| --- | --- |\n${rows}\n`), mono);
    expect(layout.pages).toBe(2);
    const headers = texts(layout.ops).filter((o) => o.text === 'Outcome');
    expect(headers.map((o) => [o.page, o.echo])).toEqual([
      [0, false],
      [1, true],
    ]);
    expect(layout.drawn.filter((t) => t === 'Outcome')).toHaveLength(1);
  });
});
