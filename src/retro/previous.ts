// Parses last retro's actions as pasted by the facilitator. Three shapes are read:
//   - plain lines, `text | owner | due`, owner and due optional;
//   - this tool's wrap-up export (export.ts): an optional one-line header,
//     `outcome | owner | due | link | status` rows or `No actions agreed.`, and
//     `Next facilitator: ...` last;
//   - the notes' action table (notes.ts): `| Outcome | Owner | Due | Link | Status |`,
//     its `| --- |` rule, and rows where `\|` is a bar inside a cell.
// Fields are trimmed, and `-` (the export's empty cell) reads as empty. Due stays free
// text, because it is last retro's own wording. Pure, so the setup preview, the dock
// and tests share it.

import { LIMITS } from './rules';
import type { PreviousInput, Result } from './types';

export type PasteError =
  | { readonly kind: 'too-many'; readonly count: number }
  | { readonly kind: 'too-long'; readonly line: number }
  | { readonly kind: 'no-text'; readonly line: number }
  | { readonly kind: 'too-many-fields'; readonly line: number };

const NEXT_FACILITATOR = /^next facilitator:/i;
const NO_ACTIONS = /^no actions agreed\.?$/i;
const RULE_CELL = /^:?-{3,}:?$/;

/** A notes table row opens and closes with a bar. A plain line with an empty action (` | Sam | Fri`) does not. */
const isTableRow = (line: string) => line.length > 1 && line.startsWith('|') && /(?<!\\)\|$/.test(line);

/** A row's cells: a notes table row splits on bars not escaped by a backslash and drops its outer bars. */
function cells(line: string): string[] {
  if (!isTableRow(line)) return line.split('|').map((f) => f.trim());
  const inner = line.replace(/^\|/, '').replace(/(?<!\\)\|$/, '');
  return inner.split(/(?<!\\)\|/).map((f) => f.replaceAll('\\|', '|').trim());
}

const empty = (f: string) => (f === '-' ? '' : f);

/** The notes table's header row or its `| --- |` rule. */
function tableChrome(fields: readonly string[]): boolean {
  return fields.every((f) => RULE_CELL.test(f)) || (fields[0]?.toLowerCase() === 'outcome' && fields[1]?.toLowerCase() === 'owner');
}

export function parsePrevious(paste: string): Result<readonly PreviousInput[], readonly PasteError[]> {
  const lines = paste.split(/\r?\n/).map((raw, i) => ({ text: raw.trim(), line: i + 1 })).filter((l) => l.text !== '');
  // The export is recognised as a whole by its last line. Every export row has five fields,
  // so only then is a first line of any other shape its header, bars and all (older exports kept them).
  const exported = lines.length > 0 && NEXT_FACILITATOR.test(lines[lines.length - 1]!.text);
  const body = exported ? lines.slice(0, -1).filter((l, i) => !(i === 0 && cells(l.text).length !== 5)) : lines;

  const items: PreviousInput[] = [];
  const errors: PasteError[] = [];
  let count = 0;
  for (const { text: raw, line } of body) {
    if (NO_ACTIONS.test(raw)) continue;
    const fields = cells(raw);
    if (isTableRow(raw) && tableChrome(fields)) continue;
    count++;
    // A plain line is action | owner | due; an export or notes row adds link and status, which a signpost has no use for.
    if (fields.length > 3 && fields.length !== 5) {
      errors.push({ kind: 'too-many-fields', line });
      continue;
    }
    const [text = '', ownerHint = '', due = ''] = fields.map(empty);
    // Measured on what is kept, so a long link in an export row never rejects its action.
    if ([text, ownerHint, due].filter((f) => f !== '').join(' | ').length > LIMITS.previousLine) errors.push({ kind: 'too-long', line });
    else if (text === '') errors.push({ kind: 'no-text', line });
    else items.push({ text, ownerHint, due });
  }
  if (count > LIMITS.previous) errors.unshift({ kind: 'too-many', count });
  return errors.length > 0 ? { ok: false, error: errors } : { ok: true, value: items };
}

/** The signposts as paste lines, so setup shows the list that is up and a round trip changes nothing. */
export function formatPrevious(items: readonly PreviousInput[]): string {
  return items.map((p) => [p.text, p.ownerHint, p.due].map((f) => f.replaceAll('|', '/')).join(' | ').replace(/( \| )+$/, '')).join('\n');
}
