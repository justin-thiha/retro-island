// Parses last retro's actions as pasted by the facilitator. Five shapes are read:
//   - plain lines, `text | owner | due`, owner and due optional;
//   - carry lines, `outcome | owner | due | kind | retros waited: N` (carry.ts), which end the notes
//     under `Carry forward:`. They say all the notes' tables do and the age, so they stand in for the tables;
//   - Copy actions for Miro (miro.ts): tab-separated rows of the same five columns as the
//     notes' table and the outcome's kind (none before T90), under a heading row, with
//     `Next facilitator` and a name last;
//   - the wrap-up export older versions copied: an optional one-line header,
//     `outcome | owner | due | link | status` rows or `No actions agreed.`, and
//     `Next facilitator: ...` last;
//   - the notes' action table (notes.ts): `| Outcome | Owner | Due | Link | Status |`,
//     its `| --- |` rule, and rows where `\|` is a bar inside a cell.
// The whole notes file pastes too: its Experiments and Actions sections are read as actions, and
// parseHealth reads its Health section, last retro's health check totals (T83).
// An insight needs no action, so it is skipped wherever it stands (D21).
// Fields are trimmed, and `-` (the export's empty cell) reads as empty, except in a carry line,
// where it means nobody or no date. Due stays free
// text, because it is last retro's own wording. Pure, so the setup preview, the dock
// and tests share it.

import type { NotesAction, NotesStatement } from './notes';
import { CARRY_HEADING, formatCarry, parseCarry, splitBars } from './carry';
import { NEXT_RETRO, TEAM } from './ownerDue';
import { LIMITS, NEW_ITEM } from './rules';
import { OUTCOME_KINDS, type PreviousInput, type Result, type TodoKind } from './types';

export type PasteError =
  | { readonly kind: 'too-many'; readonly count: number }
  | { readonly kind: 'too-long'; readonly line: number }
  | { readonly kind: 'part-too-long'; readonly line: number }
  | { readonly kind: 'broken-carry'; readonly line: number }
  | { readonly kind: 'no-text'; readonly line: number }
  | { readonly kind: 'too-many-fields'; readonly line: number };

const NEXT_FACILITATOR = /^next facilitator(:|\t)/i;
const NO_ACTIONS = /^no actions (agreed|or experiments, \d+ insights?)\.?$/i;
const RULE_CELL = /^:?-{3,}:?$/;

/** A notes table row opens and closes with a bar. A plain line with an empty action (` | Sam | Fri`) does not. */
const isTableRow = (line: string) => line.length > 1 && line.startsWith('|') && /(?<!\\)\|$/.test(line);

const STATUS_CELLS: ReadonlySet<string> = new Set(['Status', 'draft', 'not started', 'in progress'] satisfies ('Status' | NotesAction['status'])[]);

const KIND_CELLS: ReadonlySet<string> = new Set(['Kind', ...OUTCOME_KINDS]);

/** A Miro grid row has a bare status in its fifth tab-separated cell, and since T90 a kind in a sixth. An insight's status is `-`. Tabs that only align a plain line or a notes table leave a bar there. */
function isGridRow(line: string): boolean {
  const [status, kind, ...more] = line.split('\t').slice(4).map((f) => f.trim());
  if (status === undefined || more.length > 0) return false;
  return kind === undefined ? STATUS_CELLS.has(status) : KIND_CELLS.has(kind) && (STATUS_CELLS.has(status) || status === '-');
}

/** A row's cells: a Miro grid row splits on tabs; a notes table row splits on bars not escaped by a backslash and drops its outer bars. */
function cells(line: string): string[] {
  if (isGridRow(line)) return line.split('\t').map((f) => f.trim());
  if (!isTableRow(line)) return line.split('|').map((f) => f.trim());
  const inner = line.replace(/^\|/, '').replace(/(?<!\\)\|$/, '');
  return splitBars(inner);
}

const empty = (f: string) => (f === '-' ? '' : f);

/** The grid's or notes table's header row, or the notes table's `| --- |` rule. */
function tableChrome(fields: readonly string[]): boolean {
  return fields.every((f) => RULE_CELL.test(f)) || (fields[0]?.toLowerCase() === 'outcome' && fields[1]?.toLowerCase() === 'owner');
}

interface Line {
  readonly text: string;
  readonly line: number;
  /** What the notes' heading above it says it is. */
  readonly kind?: TodoKind;
}

/**
 * The paste's lines by what they hold. Under one of the headings below it is the notes, or a part of them, so
 * every `## ` line starts a section, and only the outcomes to follow up and the health check are read. Lines above the first heading are
 * the notes' own title and date when it opens with `# Retro notes`, and otherwise actions typed above the paste.
 * Lines under `Carry forward:` replace the two tables, which hold the same items.
 */
function sections(paste: string): { readonly actions: readonly Line[]; readonly health: readonly Line[]; readonly notes: boolean } {
  const all = paste.split(/\r?\n/).map((raw, i) => ({ text: raw.trim(), line: i + 1 })).filter((l) => l.text !== '');
  // The last one: the block ends the notes, and a purpose above it may read the same.
  const at = all.map((l) => l.text.toLowerCase()).lastIndexOf(CARRY_HEADING.toLowerCase());
  const lines = at < 0 ? all : all.slice(0, at);
  const after = at < 0 ? [] : all.slice(at + 1);
  const end = after.findIndex((l) => l.text.startsWith('## ') && parseCarry(l.text) === null);
  const carried = end < 0 ? after : after.slice(0, end);

  const actions: Line[] = [];
  const health: Line[] = [];
  const table = (kind: TodoKind) => (l: Line) => void (carried.length === 0 && actions.push({ ...l, kind }));
  const skip = () => undefined;
  const read = new Map<string, (l: Line) => void>([
    ['## Experiments', table('experiment')],
    ['## Actions', table('action')],
    ['## Insights', skip],
    ['## Health', (l) => void health.push(l)],
  ]);
  if (!lines.some((l) => read.has(l.text))) return { actions: [...lines, ...carried], health, notes: false };
  let into: (l: Line) => void = lines[0]!.text === '# Retro notes' ? skip : (l) => void actions.push(l);
  for (const l of lines) {
    if (l.text.startsWith('## ')) into = read.get(l.text) ?? skip;
    else into(l);
  }
  return { actions: [...actions, ...carried], health, notes: true };
}

const HEALTH_LINE = /^- (.+): (?:too few answers|\d\.\d of 5 \((\d+) from (\d+) answers\))$/;

/**
 * Last retro's health check, from pasted notes. Null when the paste is not notes, so it says nothing about a
 * health check; empty when it is notes without one. A line that no room could have written is left out.
 */
export function parseHealth(paste: string): readonly NotesStatement[] | null {
  const { health, notes } = sections(paste);
  if (!notes) return null;
  return health.flatMap(({ text: line }): NotesStatement[] => {
    const m = HEALTH_LINE.exec(line);
    if (m === null) return [];
    const [, text = '', sum, n] = m;
    if (sum === undefined) return [{ text, total: 'too few' }];
    const total = { sum: Number(sum), n: Number(n) };
    return total.n >= LIMITS.moodHistogramMin && total.sum >= total.n && total.sum <= total.n * 5 ? [{ text, total }] : [];
  });
}

export function parsePrevious(paste: string): Result<readonly PreviousInput[], readonly PasteError[]> {
  const { actions: lines } = sections(paste);
  // The export is recognised as a whole by its last line. Every pipe export row has five fields and every grid row
  // is known by its cells, so only then is a first line of any other shape its header, bars and all (older exports kept them).
  const exported = lines.length > 0 && NEXT_FACILITATOR.test(lines[lines.length - 1]!.text) && parseCarry(lines[lines.length - 1]!.text) === null;
  const body = exported ? lines.slice(0, -1).filter((l, i) => !(i === 0 && !isGridRow(l.text) && cells(l.text).length !== 5)) : lines;

  const items: PreviousInput[] = [];
  const errors: PasteError[] = [];
  let count = 0;
  for (const { text: raw, line, kind: under } of body) {
    if (NO_ACTIONS.test(raw)) continue;
    const carry = parseCarry(raw);
    if (carry !== null) {
      count++;
      // Held to the room's own limits, not a typed line's: an outcome may be longer than that line.
      if (carry.text === '') errors.push({ kind: 'no-text', line });
      else if ([carry.text, carry.ownerHint, carry.due].some((f) => [...f].length > LIMITS.longText)) errors.push({ kind: 'part-too-long', line });
      else items.push(carry);
      continue;
    }
    const fields = cells(raw);
    const grid = isGridRow(raw);
    if ((grid || isTableRow(raw)) && tableChrome(fields)) continue;
    if (grid && fields[5] === 'insight') continue;
    count++;
    // A plain line is action | owner | due; an export, grid or notes row adds link, status and kind, of which a signpost keeps the kind.
    if (fields.length > 3 && fields.length !== 5 && !grid) {
      errors.push({ kind: 'too-many-fields', line });
      continue;
    }
    // A carry line mistyped by hand, which would otherwise pass for an export row and lose its kind and age.
    if (fields.length === 5 && /\bwaited\b/i.test(fields[4]!)) {
      errors.push({ kind: 'broken-carry', line });
      continue;
    }
    const [text = '', ownerHint = '', due = ''] = fields.map(empty);
    // Measured on what is kept, so a long link in an export row never rejects its action.
    if ([text, ownerHint, due].filter((f) => f !== '').join(' | ').length > LIMITS.previousLine) errors.push({ kind: 'too-long', line });
    else if (text === '') errors.push({ kind: 'no-text', line });
    else {
      const experiment = grid ? fields[5] === 'experiment' : under === 'experiment';
      items.push({ text, ownerHint, due, ...(experiment ? { kind: 'experiment' } : {}) });
    }
  }
  if (count > LIMITS.previous) errors.unshift({ kind: 'too-many', count });
  return errors.length > 0 ? { ok: false, error: errors } : { ok: true, value: items };
}

/** Everything a signpost holds, with a blank owner and due as what they stand for once it is kept. */
const filled = (p: PreviousInput): Required<PreviousInput> => ({ ...NEW_ITEM, ...p, ownerHint: p.ownerHint || TEAM, due: p.due || NEXT_RETRO });

/** Whether two lists would put up the same signposts. */
export function samePrevious(a: readonly PreviousInput[], b: readonly PreviousInput[]): boolean {
  const lines = (items: readonly PreviousInput[]) => items.map((p) => formatCarry(filled(p))).join('\n');
  return lines(a) === lines(b);
}

/** The signposts as paste lines, so setup shows the list that is up and a round trip changes nothing. A carry line wherever a plain one would lose something. */
export function formatPrevious(items: readonly PreviousInput[]): string {
  return items
    .map((p) => {
      const plain = [p.text, p.ownerHint, p.due].join(' | ').replace(/( \| )+$/, '');
      const read = parsePrevious(plain);
      return read.ok && samePrevious(read.value, [p]) ? plain : formatCarry(filled(p));
    })
    .join('\n');
}
