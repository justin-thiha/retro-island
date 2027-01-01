// A parser for exactly the Markdown that src/retro/notes.ts writes, so the summit sheet can
// draw it formatted. Pure, no DOM or three.js. Anything outside these constructs reads as a
// paragraph, the way a Markdown viewer shows text it does not recognise.
//
//   # / ## / ### headings      - bullets       1. numbered items, each with at most one
//                                              bullet of its own, indented under its text
//   paragraphs (lines joined)   **bold**        | table | rows | after a | --- | separator
//   \| inside a table cell is a literal pipe.

export interface Span {
  readonly text: string;
  readonly bold: boolean;
}

export type Inline = readonly Span[];

export interface ListItem {
  readonly marker: string;
  readonly text: Inline;
  /** The bullet nested under it: a topic's note. */
  readonly under?: Inline;
}

export type Block =
  | { readonly kind: 'heading'; readonly level: 1 | 2 | 3; readonly text: Inline }
  | { readonly kind: 'paragraph'; readonly text: Inline }
  | { readonly kind: 'list'; readonly ordered: boolean; readonly items: readonly ListItem[] }
  | { readonly kind: 'table'; readonly header: readonly Inline[]; readonly rows: readonly (readonly Inline[])[] };

/** `**bold**` runs; an unpaired `**` stays literal. Adjacent spans never share a weight. */
export function parseInline(text: string): Inline {
  const parts = text.split('**');
  // An even number of parts means one `**` has no partner: glue it back onto the text after it.
  if (parts.length % 2 === 0) {
    const tail = parts.splice(-2, 2).join('**');
    parts.push(tail);
  }
  const spans: Span[] = [];
  parts.forEach((part, i) => {
    if (part === '') return;
    const bold = i % 2 === 1;
    const last = spans[spans.length - 1];
    if (last && last.bold === bold) spans[spans.length - 1] = { text: last.text + part, bold };
    else spans.push({ text: part, bold });
  });
  return spans;
}

/** The cells of a `| a | b |` row, with `\|` read as a pipe inside a cell. */
function cells(line: string): string[] {
  const inner = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const out: string[] = [];
  let cell = '';
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === '\\' && inner[i + 1] === '|') {
      cell += '|';
      i++;
    } else if (ch === '|') {
      out.push(cell.trim());
      cell = '';
    } else cell += ch;
  }
  out.push(cell.trim());
  return out;
}

const isRow = (line: string | undefined): line is string => line !== undefined && line.trim().startsWith('|');
const isSeparator = (line: string | undefined) => isRow(line) && cells(line).every((c) => /^:?-{3,}:?$/.test(c));

const HEADING = /^(#{1,3}) (.*)$/;
const BULLET = /^- (.*)$/;
const NUMBERED = /^(\d+)\. (.*)$/;
const NESTED = /^ {3,}- (.*)$/;

export function parseNotes(markdown: string): Block[] {
  const lines = markdown.split('\n');
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (line.trim() === '') {
      i++;
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({ kind: 'heading', level: heading[1]!.length as 1 | 2 | 3, text: parseInline(heading[2]!.trim()) });
      i++;
      continue;
    }
    if (isRow(line) && isSeparator(lines[i + 1])) {
      const header = cells(line).map(parseInline);
      const rows: Inline[][] = [];
      i += 2;
      while (isRow(lines[i])) rows.push(cells(lines[i++]!).map(parseInline));
      blocks.push({ kind: 'table', header, rows });
      continue;
    }
    const ordered = NUMBERED.test(line);
    if (ordered || BULLET.test(line)) {
      const pattern = ordered ? NUMBERED : BULLET;
      const items: ListItem[] = [];
      for (let m = pattern.exec(lines[i] ?? ''); m; m = pattern.exec(lines[++i] ?? '')) {
        const item = ordered ? { marker: `${m[1]}.`, text: parseInline(m[2]!) } : { marker: '•', text: parseInline(m[1]!) };
        const nested = ordered ? NESTED.exec(lines[i + 1] ?? '') : null;
        if (nested) i++;
        items.push(nested ? { ...item, under: parseInline(nested[1]!) } : item);
      }
      blocks.push({ kind: 'list', ordered, items });
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i]!.trim() !== '' && !HEADING.test(lines[i]!) && !BULLET.test(lines[i]!) && !NUMBERED.test(lines[i]!) && !(isRow(lines[i]) && isSeparator(lines[i + 1]))) {
      para.push(lines[i++]!.trim());
    }
    blocks.push({ kind: 'paragraph', text: parseInline(para.join(' ')) });
  }
  return blocks;
}
