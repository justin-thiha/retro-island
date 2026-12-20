// The full notes: the facilitator's download and the sheet printed at the summit.
// Pure and deterministic. NotesView names only what every player's view holds
// identically, so the printout and the file agree for everyone.

import { MOOD_INFO } from '../board/moods';
import { nameIn, oneLine, ownerName } from './export';
import type { MoodView, PlayerView, PublicCard, VotesView } from './project';
import { COLUMNS, MOODS, type Column, type Mood, type PrevStatus, type Progress } from './types';

type Shared<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export type NotesView = Pick<
  PlayerView,
  'purpose' | 'previous' | 'cards' | 'themes' | 'topic' | 'discussed' | 'actions' | 'players' | 'nextFacilitator'
> & {
  readonly mood: Shared<MoodView, 'mine'>;
  readonly votes: Shared<VotesView, 'mine'>;
};

export const COLUMN_LABEL: Readonly<Record<Column, string>> = {
  well: 'Went well',
  improve: 'To improve',
  ask: 'Question',
};

const pad = (n: number) => String(n).padStart(2, '0');

/** The local calendar date of `at`, as YYYY-MM-DD. The dock and the world both date the notes with it. */
export function notesDate(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function cell(text: string | null): string {
  return (text ?? '').replaceAll('|', '\\|') || '-';
}

function joined(...parts: readonly string[]): string {
  return parts.map(oneLine).filter((p) => p !== '').join(', ');
}

export interface NotesCard {
  readonly column: Column;
  readonly text: string;
}

export interface NotesTheme {
  readonly name: string;
  /** Null until voting closes. */
  readonly votes: number | null;
  readonly cards: readonly NotesCard[];
}

export interface NotesPrevious {
  readonly text: string;
  /** Owner and due date as typed, or empty. */
  readonly detail: string;
  readonly status: PrevStatus['kind'];
  readonly rescopedAs: { readonly outcome: string; readonly detail: string } | null;
}

export interface NotesAction {
  readonly outcome: string;
  readonly owner: string | null;
  /** The date, or last retro's due as text while a carried draft has no date. */
  readonly due: string | null;
  readonly link: string | null;
  readonly status: Progress | 'draft';
}

/**
 * What the notes say, before anyone decides how they look. The Markdown file, the summit sheet
 * and the styled report all read this, so none can say something the others do not. Every string
 * is on one line. Cards carry no id and no author.
 */
export interface Notes {
  readonly header: string;
  readonly date: string;
  readonly purpose: string | null;
  readonly mood: Readonly<Record<Mood, number>> | null;
  readonly previous: readonly NotesPrevious[];
  readonly themes: readonly NotesTheme[];
  readonly ungrouped: readonly NotesCard[];
  readonly discussed: readonly string[];
  readonly actions: readonly NotesAction[];
  readonly nextFacilitator: string | null;
}

function byColumn(cards: readonly PublicCard[]): NotesCard[] {
  return COLUMNS.flatMap((column) => cards.filter((c) => c.column === column).map((c) => ({ column, text: oneLine(c.text) })));
}

export function buildNotes(view: NotesView, header: string, date: string): Notes {
  const votes = view.votes;
  const topics = view.topic !== null && !view.discussed.includes(view.topic.theme) ? [...view.discussed, view.topic.theme] : view.discussed;
  return {
    header: oneLine(header),
    date,
    purpose: oneLine(view.purpose) || null,
    mood: view.mood.kind === 'closed' ? view.mood.histogram : null,
    previous: view.previous.map(({ text, ownerHint, due, status }) => ({
      text: oneLine(text),
      detail: joined(ownerHint, due),
      status: status.kind,
      rescopedAs: status.kind === 'rescoped' ? { outcome: oneLine(status.outcome), detail: joined(status.ownerHint, status.due ?? '') } : null,
    })),
    themes: view.themes.map((t) => ({
      name: oneLine(t.name),
      votes: votes.kind === 'closed' ? (votes.tallies[t.id] ?? 0) : null,
      cards: byColumn(view.cards.filter((c) => c.theme === t.id)),
    })),
    ungrouped: byColumn(view.cards.filter((c) => c.theme === null)),
    discussed: topics.map((id) => oneLine(view.themes.find((t) => t.id === id)?.name ?? 'unknown')),
    actions: view.actions.map((a) => ({
      outcome: oneLine(a.outcome),
      owner: oneLine(ownerName(view.players, a) ?? '') || null,
      due: a.due ?? (oneLine(a.dueHint) || null),
      link: oneLine(a.link) || null,
      status: a.stage === 'planted' ? a.progress : 'draft',
    })),
    nextFacilitator: view.nextFacilitator === null ? null : oneLine(nameIn(view.players, view.nextFacilitator)),
  };
}

export const votesText = (n: number): string => `${n} ${n === 1 ? 'vote' : 'votes'}`;

const suffix = (detail: string): string => (detail === '' ? '' : ` (${detail})`);

function previousLine(p: NotesPrevious): string {
  const status = p.rescopedAs === null ? p.status : `rescoped as ${p.rescopedAs.outcome}${suffix(p.rescopedAs.detail)}`;
  return `- ${p.text}${suffix(p.detail)}: ${status}`;
}

const cardLine = (c: NotesCard): string => `- ${COLUMN_LABEL[c.column]}: ${c.text}`;

function section(title: string, body: readonly string[]): string[] {
  return [`## ${title}`, '', ...body, ''];
}

export function formatNotes(view: NotesView, header: string, date: string): string {
  const notes = buildNotes(view, header, date);
  const { mood } = notes;
  const cards = [
    ...notes.themes.flatMap((t) => [`### ${t.name}${t.votes === null ? '' : suffix(votesText(t.votes))}`, '', ...t.cards.map(cardLine), '']),
    ...(notes.ungrouped.length === 0 ? [] : ['### Ungrouped', '', ...notes.ungrouped.map(cardLine), '']),
  ];
  const rows = notes.actions.map((a) => `| ${[cell(a.outcome), cell(a.owner), cell(a.due), cell(a.link), a.status].join(' | ')} |`);
  const lines = [
    '# Retro notes',
    '',
    ...(notes.header === '' ? [] : [notes.header, '']),
    `Date: ${notes.date}`,
    '',
    ...section('Purpose', [notes.purpose ?? 'Not set.']),
    ...(mood === null ? [] : section('Mood', MOODS.map((m) => `- ${MOOD_INFO[m].label}: ${mood[m]}`))),
    ...section('Previous actions', notes.previous.length === 0 ? ['None.'] : notes.previous.map(previousLine)),
    '## Themes',
    '',
    ...(cards.length === 0 ? ['No cards were revealed.', ''] : cards),
    ...section('Discussed', notes.discussed.length === 0 ? ['No topics discussed.'] : notes.discussed.map((name, i) => `${i + 1}. ${name}`)),
    ...section(
      'Actions',
      rows.length === 0 ? ['No actions agreed.'] : ['| Outcome | Owner | Due | Link | Status |', '| --- | --- | --- | --- | --- |', ...rows],
    ),
    ...section('Next facilitator', [notes.nextFacilitator ?? 'Not chosen.']),
  ];
  return lines.join('\n').trimEnd() + '\n';
}

/** The notes printed for everyone at the summit, or null before the facilitator finishes. */
export function printedNotes(view: NotesView & Pick<PlayerView, 'finish'>): string | null {
  return view.finish === null ? null : formatNotes(view, view.finish.header, notesDate(view.finish.at));
}

/** The same finished notes as data, for the styled report. Null before the facilitator finishes. */
export function finishedNotes(view: NotesView & Pick<PlayerView, 'finish'>): Notes | null {
  return view.finish === null ? null : buildNotes(view, view.finish.header, notesDate(view.finish.at));
}
