// Lays the parsed notes out on the summit sheet's pages: what text goes where, at what size
// and weight, and where the table's rules fall. Pure: the caller passes a text measurer (the
// canvas's in the browser, a fixed-width one in tests), and the painter only replays the ops.

import type { Block, Inline } from './notesMarkdown';

export interface Font {
  readonly size: number;
  readonly bold: boolean;
}

const FAMILY = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

/** The canvas `font` value for a layout font. */
export const cssFont = (f: Font) => `${f.bold ? 700 : 400} ${f.size}px ${FAMILY}`;

export type Measure = (text: string, font: Font) => number;

/** One page in layout units; the painter scales it to pixels. Same proportions as the sheet. */
export const PAGE = { width: 1024, height: Math.round((1024 * 11) / 6), margin: 64 } as const;

/** Past this many pages side by side the type shrinks instead, so the sheet stays walkable. */
export const MAX_PAGES = 3;
const MIN_SCALE = 0.5;

const BODY = 30;
const HEADING_SIZE = { 1: 64, 2: 46, 3: 36 } as const;
const LEAD = 1.38;
const INDENT = 34;
const CELL_PAD = 12;

export type Op =
  | {
      readonly kind: 'text';
      readonly page: number;
      readonly x: number;
      /** The baseline. */
      readonly y: number;
      readonly text: string;
      readonly font: Font;
      /** Drawn again for the reader (a repeated table header, a page number), not part of the notes. */
      readonly echo: boolean;
    }
  | { readonly kind: 'rule'; readonly page: number; readonly x: number; readonly y: number; readonly w: number; readonly h: number }
  | { readonly kind: 'shade'; readonly page: number; readonly x: number; readonly y: number; readonly w: number; readonly h: number };

export interface SheetLayout {
  readonly pages: number;
  /** The type scale the notes fit at: 1, or less when they would need more than MAX_PAGES. */
  readonly scale: number;
  readonly ops: readonly Op[];
  /** Every piece of note text in reading order, as drawn. */
  readonly drawn: readonly string[];
}

interface Segment {
  readonly text: string;
  readonly bold: boolean;
  readonly x: number;
}

/** Word-wraps styled text into lines of segments no wider than `width`; a word longer than a line is split. */
export function wrapInline(text: Inline, width: number, size: number, measure: Measure): Segment[][] {
  const words: { text: string; bold: boolean; space: boolean }[] = [];
  for (const span of text) {
    span.text.split(/( +)/).forEach((piece) => {
      if (piece === '') return;
      if (piece.trim() === '') {
        const last = words[words.length - 1];
        if (last) last.space = true;
        return;
      }
      words.push({ text: piece, bold: span.bold, space: false });
    });
  }
  const lines: Segment[][] = [];
  let line: Segment[] = [];
  let x = 0;
  let gap = false;
  const flush = () => {
    if (line.length) lines.push(line);
    line = [];
    x = 0;
    gap = false;
  };
  const place = (word: string, bold: boolean) => {
    const font = { size, bold };
    const lead = gap && line.length ? ' ' : '';
    const w = measure(lead + word, font);
    if (x + w <= width || line.length === 0) {
      if (x + w > width) {
        // Alone on the line and still too wide: keep as many characters as fit.
        const chars = [...word];
        let n = Math.max(1, chars.length - 1);
        while (n > 1 && measure(chars.slice(0, n).join(''), font) > width) n--;
        line.push({ text: chars.slice(0, n).join(''), bold, x });
        flush();
        if (n < chars.length) place(chars.slice(n).join(''), bold);
        return;
      }
      const prev = line[line.length - 1];
      if (prev && prev.bold === bold) line[line.length - 1] = { ...prev, text: prev.text + lead + word };
      else line.push({ text: lead + word, bold, x });
      x += w;
      return;
    }
    flush();
    place(word, bold);
  };
  for (const word of words) {
    place(word.text, word.bold);
    gap = word.space;
  }
  flush();
  return lines.length ? lines : [[]];
}

/** Column widths that fill `width`: natural widths when they fit, else shared out so short columns keep theirs. */
export function columnWidths(natural: readonly number[], width: number): number[] {
  const total = natural.reduce((a, b) => a + b, 0);
  if (total <= width) return natural.map((n) => (n * width) / total);
  const out = natural.map(() => 0);
  let open = natural.map((_, i) => i);
  let left = width;
  for (;;) {
    const fair = left / open.length;
    const fits = open.filter((i) => natural[i]! <= fair);
    if (fits.length === 0) {
      for (const i of open) out[i] = fair;
      return out;
    }
    for (const i of fits) {
      out[i] = natural[i]!;
      left -= natural[i]!;
    }
    open = open.filter((i) => !fits.includes(i));
    if (open.length === 0) return out;
  }
}

const plainText = (text: Inline) => text.map((s) => s.text).join('');

function layoutAt(blocks: readonly Block[], measure: Measure, k: number): Omit<SheetLayout, 'scale'> {
  const ops: Op[] = [];
  const drawn: string[] = [];
  const left = PAGE.margin;
  const width = PAGE.width - PAGE.margin * 2;
  const bottom = PAGE.height - PAGE.margin * 1.4;
  const body = BODY * k;
  let page = 0;
  let y = PAGE.margin;

  const text = (x: number, baseline: number, t: string, font: Font, echo = false) => {
    if (t === '') return;
    ops.push({ kind: 'text', page, x, y: baseline, text: t, font, echo });
    if (!echo) drawn.push(t);
  };
  const newPage = () => {
    page++;
    y = PAGE.margin;
  };
  /** Starts a new page unless `h` more fits; never on an empty page. */
  const room = (h: number) => {
    if (y + h > bottom && y > PAGE.margin) newPage();
  };
  const gap = (h: number) => {
    if (y > PAGE.margin) y += h;
  };
  const lines = (t: Inline, x: number, w: number, size: number, bold = false) => {
    const lh = size * LEAD;
    for (const line of wrapInline(bold ? t.map((s) => ({ ...s, bold: true })) : t, w, size, measure)) {
      room(lh);
      for (const seg of line) text(x + seg.x, y + size * 1.02, seg.text, { size, bold: seg.bold });
      y += lh;
    }
  };

  blocks.forEach((block, b) => {
    switch (block.kind) {
      case 'heading': {
        const size = HEADING_SIZE[block.level] * k;
        gap(block.level === 1 ? 0 : body * (block.level === 2 ? 1.1 : 0.7));
        // Keep a heading with the first line after it.
        room(size * LEAD + body * LEAD * (b + 1 < blocks.length ? 1.6 : 0));
        lines(block.text, left, width, size, true);
        if (block.level < 3) {
          ops.push({ kind: 'rule', page, x: left, y: y - size * 0.18, w: width, h: block.level === 1 ? 4 * k : 2 * k });
          y += body * 0.3;
        }
        y += body * 0.25;
        return;
      }
      case 'paragraph':
        lines(block.text, left, width, body);
        y += body * 0.45;
        return;
      case 'list': {
        const markerW = Math.max(...block.items.map((item) => measure(item.marker, { size: body, bold: block.ordered })));
        const textX = left + INDENT * k + markerW + body * 0.45;
        const bullet = { size: body, bold: false };
        const underX = textX + measure('•', bullet) + body * 0.45;
        for (const item of block.items) {
          room(body * LEAD);
          text(left + INDENT * k, y + body * 1.02, item.marker, { size: body, bold: block.ordered });
          lines(item.text, textX, left + width - textX, body);
          if (item.under) {
            room(body * LEAD);
            text(textX, y + body * 1.02, '•', bullet);
            lines(item.under, underX, left + width - underX, body);
          }
          y += body * 0.12;
        }
        y += body * 0.35;
        return;
      }
      case 'table': {
        const size = body * 0.9;
        const pad = CELL_PAD * k;
        const lh = size * LEAD;
        const all = [block.header, ...block.rows];
        const cols = block.header.length;
        const natural = Array.from({ length: cols }, (_, c) =>
          Math.max(...all.map((row, r) => measure(plainText(row[c] ?? []), { size, bold: r === 0 }))) + pad * 2,
        );
        const widths = columnWidths(natural, width);
        const xs = widths.map((_, c) => left + widths.slice(0, c).reduce((a, b) => a + b, 0));
        const wrapped = all.map((row, r) =>
          widths.map((w, c) => wrapInline((row[c] ?? []).map((s) => ({ ...s, bold: s.bold || r === 0 })), w - pad * 2, size, measure)),
        );
        const heightOf = (r: number) => Math.max(...wrapped[r]!.map((cell) => cell.length)) * lh + pad * 1.2;
        const drawRow = (r: number, echo: boolean) => {
          const h = heightOf(r);
          if (r === 0) ops.push({ kind: 'shade', page, x: left, y, w: width, h });
          ops.push({ kind: 'rule', page, x: left, y, w: width, h: r === 0 ? 3 * k : 1.5 * k });
          wrapped[r]!.forEach((cell, c) => {
            cell.forEach((line, l) => {
              for (const seg of line) text(xs[c]! + pad + seg.x, y + pad * 0.6 + l * lh + size * 1.02, seg.text, { size, bold: seg.bold }, echo);
            });
          });
          for (const x of [...xs, left + width]) ops.push({ kind: 'rule', page, x, y, w: 1.5 * k, h });
          y += h;
          ops.push({ kind: 'rule', page, x: left, y, w: width, h: r === 0 || r === all.length - 1 ? 3 * k : 1.5 * k });
        };
        room(heightOf(0) + (all.length > 1 ? heightOf(1) : 0));
        drawRow(0, false);
        for (let r = 1; r < all.length; r++) {
          if (y + heightOf(r) > bottom) {
            newPage();
            // A table that runs onto the next page repeats its header there.
            drawRow(0, true);
          }
          drawRow(r, false);
        }
        y += body * 0.6;
        return;
      }
    }
  });

  const pages = page + 1;
  if (pages > 1) {
    for (let p = 0; p < pages; p++) {
      const label = `${p + 1} / ${pages}`;
      const font = { size: BODY * 0.8, bold: false };
      ops.push({ kind: 'text', page: p, x: (PAGE.width - measure(label, font)) / 2, y: PAGE.height - PAGE.margin * 0.55, text: label, font, echo: true });
    }
  }
  return { pages, ops, drawn };
}

/**
 * The notes laid out at full type size over as many pages as they need, up to MAX_PAGES side by
 * side; beyond that the type shrinks until they fit (and only below MIN_SCALE do they spill over).
 */
export function layoutNotes(blocks: readonly Block[], measure: Measure): SheetLayout {
  let scale = 1;
  let out = layoutAt(blocks, measure, scale);
  while (out.pages > MAX_PAGES && scale > MIN_SCALE) {
    scale = Math.max(MIN_SCALE, scale * 0.92);
    out = layoutAt(blocks, measure, scale);
  }
  return { ...out, scale };
}
