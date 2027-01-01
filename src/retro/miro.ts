// What a facilitator pastes into the team's Miro board (D9): themes as rows, outcomes as a
// grid, and a bulleted summary. Each is one or more clipboard items holding the same content as
// HTML and as plain text. Pure, and built on buildNotes, so a copy says only what the notes say
// and no card carries an author (D5).

import { MOOD_INFO } from '../board/moods';
import { answersText, buildNotes, confidenceLines, healthLines, noActionsText, previousText, votesText, type NotesAction, type NotesCard, type NotesView } from './notes';
import { MOODS, type OutcomeKind, type Todo } from './types';

export interface Clip {
  readonly html: string;
  readonly text: string;
  /** From 1. */
  readonly part: number;
  readonly parts: number;
}

type Body = Pick<Clip, 'html' | 'text'>;

/** Characters Miro takes in one paste. */
export const MIRO_PASTE_LIMIT = 6000;

const fits = (b: Body): boolean => b.html.length <= MIRO_PASTE_LIMIT && b.text.length <= MIRO_PASTE_LIMIT;

function escapeHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function table(rows: readonly (readonly string[])[]): Body {
  const html = rows.map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('');
  return { html: `<table><tbody>${html}</tbody></table>`, text: rows.map((r) => r.join('\t')).join('\n') };
}

function list(items: readonly string[]): Body {
  return { html: `<ul>${items.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>`, text: items.map((i) => `- ${i}`).join('\n') };
}

/** Items in order, in as few runs as fit one paste each. An item is never cut; anything typed in the app fits in one. */
function runs<T>(items: readonly T[], render: (run: readonly T[]) => Body): T[][] {
  const out: T[][] = [];
  for (const item of items) {
    const last = out.at(-1);
    if (last !== undefined && fits(render([...last, item]))) last.push(item);
    else out.push([item]);
  }
  return out;
}

const numbered = (bodies: readonly Body[]): Clip[] => bodies.map((b, i) => ({ ...b, part: i + 1, parts: bodies.length }));

/** A row too long for one paste, cut into several that each repeat its title. */
function cutRow([title, ...cards]: readonly [string, ...string[]]): string[][] {
  if (fits(table([[title, ...cards]]))) return [[title, ...cards]];
  const again = `${title} (continued)`;
  return runs(cards, (run) => table([[again, ...run]])).map((run, i) => [i === 0 ? title : again, ...run]);
}

/**
 * One row per theme, most votes first, then the cards in no theme: the title, then each card in a
 * cell of its own. Miro lays each row out as a line of stickies, so a theme's cards sit beside its
 * title; a row pasted alone wraps into a block that starts with its title.
 * Rows are not padded to one length, because Miro makes a blank sticky of every empty cell.
 * Empty when no card is revealed.
 */
export function themesClip(view: NotesView): readonly Clip[] {
  const notes = buildNotes(view, '', '');
  const row = (title: string, cards: readonly NotesCard[]): [string, ...string[]] => [title, ...cards.map((c) => `${c.column.label}: ${c.text}`)];
  const rows = [
    // The sort is stable, so ties keep creation order, as the vote ranking does.
    ...[...notes.themes]
      .sort((a, b) => (b.votes ?? 0) - (a.votes ?? 0))
      .map((t) => row(t.votes === null ? t.name : `${t.name} (${votesText(t.votes)})`, t.cards)),
    ...(notes.ungrouped.length === 0 ? [] : [row('Ungrouped', notes.ungrouped)]),
  ];
  return numbered(runs(rows.flatMap(cutRow), table).map(table));
}

const ACTION_HEAD = ['Outcome', 'Owner', 'Due', 'Link', 'Status', 'Kind'] as const;

/** One row per experiment, action and insight, in that order, then the next facilitator. Setup reads the text back as last retro's actions (previous.ts). */
export function actionsClip(view: NotesView): readonly Clip[] {
  const notes = buildNotes(view, '', '');
  const todo = (kind: Todo['kind']) => (a: NotesAction) => [a.outcome || '-', a.owner ?? '-', a.due ?? '-', a.link ?? '-', a.status, kind];
  const rows = [
    ...notes.experiments.map(todo('experiment')),
    ...(notes.actions.length === 0 ? [[noActionsText(notes), '', '', '', '', '']] : notes.actions.map(todo('action'))),
    ...notes.insights.map((i) => [i.outcome || '-', '-', '-', i.link ?? '-', i.draft ? 'draft' : '-', 'insight' satisfies OutcomeKind]),
    ['Next facilitator', notes.nextFacilitator ?? 'not chosen', '', '', '', ''],
  ];
  const grid = (run: readonly (readonly string[])[]) => table([ACTION_HEAD, ...run]);
  return numbered(runs(rows, grid).map(grid));
}

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

export function summaryClip(view: NotesView): readonly Clip[] {
  const notes = buildNotes(view, '', '');
  const { mood, previous } = notes;
  const done = previous.filter((p) => p.status === 'done').length;
  const items = [
    `Purpose: ${notes.purpose ?? 'not set'}`,
    ...(mood === null ? [] : [`Mood: ${MOODS.map((m) => `${MOOD_INFO[m].label} ${mood[m]}`).join(', ')}`]),
    ...healthLines(notes).map((line) => `Health: ${line}`),
    ...(previous.length === 0 ? ['Previous actions: none'] : previous.map((p) => `Previous action: ${previousText(p)}`)),
    ...(notes.discussed.length === 0 ? ['Discussed: no topics'] : notes.discussed.map((t) => `Discussed: ${t.name}${t.note === null ? '' : `: ${t.note}`}`)),
    ...confidenceLines(notes).map((line) => `How sure we are: ${line}`),
    ...(notes.rating === null ? [] : [`Worth the time: ${answersText(notes.rating)}`]),
    `Recap: ${[
      count(view.players.length, 'person', 'people'),
      count(view.cards.length, 'card'),
      count(view.themes.length, 'theme'),
      `${done} of ${count(previous.length, 'previous action')} done`,
    ].join(', ')}`,
  ];
  return numbered(runs(items, list).map(list));
}
