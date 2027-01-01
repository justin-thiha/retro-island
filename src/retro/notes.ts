// The full notes: the facilitator's download and the sheet printed at the summit.
// Pure and deterministic. NotesView names only what every player's view holds
// identically, so the printout and the file agree for everyone.

import { MOOD_INFO } from '../board/moods';
import { actionAge, barCell, CARRY_HEADING, formatCarry, nextAge } from './carry';
import { oneLine } from './export';
import type { ColumnSpec, Format } from './formats';
import { dueFromText, dueText, nameIn, NONE, ownerIn, ownerName } from './ownerDue';
import type { ConfidenceView, HealthView, MoodView, PlayerView, PublicCard, RatingView, Total, VotesView } from './project';
import { hasOutcome, isTodo } from './rules';
import { MOODS, type Mood, type PrevStatus, type Progress, type ActionDue, type ActionOwner, type Todo, type TodoKind } from './types';

type Shared<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export type NotesView = Pick<
  PlayerView,
  'purpose' | 'format' | 'previous' | 'cards' | 'themes' | 'topic' | 'discussed' | 'topicNotes' | 'actions' | 'players' | 'nextFacilitator'
> & {
  readonly mood: Shared<MoodView, 'mine'>;
  readonly health: Shared<HealthView, 'mine'>;
  readonly votes: Shared<VotesView, 'mine'>;
  readonly confidence: Shared<ConfidenceView, 'mine'>;
  readonly rating: Shared<RatingView, 'mine'>;
};

const pad = (n: number) => String(n).padStart(2, '0');

/** The local calendar date of `at`, as YYYY-MM-DD. The dock and the world both date the notes with it. */
export function notesDate(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function joined(...parts: readonly string[]): string {
  return parts.map(oneLine).filter((p) => p !== '' && p !== NONE).join(', ');
}

export interface NotesCard {
  readonly column: ColumnSpec;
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
  readonly status: PrevStatus['kind'] | 'dropped';
  readonly rescopedAs: { readonly outcome: string; readonly detail: string } | null;
}

export interface NotesTopic {
  readonly name: string;
  /** What the facilitator wrote down on it, or null. */
  readonly note: string | null;
}

/** A closed 1 to 5 question: its total, or that too few answered for the room to send one. */
export type Answers = Total | 'too few';

export interface NotesStatement {
  readonly text: string;
  readonly total: Answers;
}

/** An action or an experiment. */
export interface NotesAction {
  readonly outcome: string;
  readonly owner: string | null;
  readonly due: string | null;
  readonly link: string | null;
  readonly status: Progress | 'draft';
  /** How sure the room is that it happens. Null until the vote closes. */
  readonly confidence: Answers | null;
}

/** Something the next retro picks up: an action or experiment agreed here, or one from last retro that nobody marked. */
export interface NotesOpenItem {
  readonly outcome: string;
  readonly owner: string | null;
  /** Its owner is someone outside the team. */
  readonly outside: boolean;
  readonly due: string | null;
  readonly kind: TodoKind;
  /** Retros it has been carried through, this one included. 0 when it is new. */
  readonly waited: number;
}

export interface NotesInsight {
  readonly outcome: string;
  /** Not planted yet: only in notes saved or copied before Finish. */
  readonly draft: boolean;
  readonly link: string | null;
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
  /** The health check's statements in the room's order. Null when there was none, or it has not closed. */
  readonly health: readonly NotesStatement[] | null;
  readonly previous: readonly NotesPrevious[];
  /** The retro's columns, in display order, the empty ones included. */
  readonly columns: readonly ColumnSpec[];
  readonly themes: readonly NotesTheme[];
  readonly ungrouped: readonly NotesCard[];
  readonly discussed: readonly NotesTopic[];
  readonly experiments: readonly NotesAction[];
  readonly actions: readonly NotesAction[];
  readonly insights: readonly NotesInsight[];
  /** Longest wait first. */
  readonly open: readonly NotesOpenItem[];
  /** How worthwhile the retro was. Null until the rating closes. */
  readonly rating: Answers | null;
  readonly nextFacilitator: string | null;
}

/** Each statement of a closed check with its total. The board, setup and the notes all read it. */
export function healthTotals(health: NotesView['health']): readonly NotesStatement[] | null {
  return health.kind === 'closed' ? health.statements.map(({ id, text }) => ({ text, total: health.totals[id] ?? 'too few' })) : null;
}

function byColumn(format: Format, cards: readonly PublicCard[]): NotesCard[] {
  return format.columns.flatMap((column) => cards.filter((c) => c.column === column.id).map((c) => ({ column, text: oneLine(c.text) })));
}

function todos(view: NotesView, kind: Todo['kind']): NotesAction[] {
  return view.actions.filter(isTodo).filter((a) => a.kind === kind).map((a) => ({
    outcome: oneLine(a.outcome),
    owner: oneLine(ownerName(view.players, a.owner) ?? '') || null,
    due: dueText(a.due),
    link: oneLine(a.link) || null,
    status: a.stage === 'planted' ? a.progress : 'draft',
    confidence: a.stage === 'planted' && view.confidence.kind === 'closed' ? (view.confidence.totals[a.id] ?? 'too few') : null,
  }));
}

function openItems({ players, previous, actions }: NotesView): NotesOpenItem[] {
  const item = (outcome: string, owner: ActionOwner, due: ActionDue, kind: TodoKind, waited: number): NotesOpenItem => ({
    outcome: oneLine(outcome),
    owner: oneLine(ownerName(players, owner) ?? '') || null,
    outside: owner.kind === 'outside',
    due: dueText(due),
    kind,
    waited,
  });
  return [
    ...previous.filter((p) => p.status.kind === 'open').map((p) => item(p.text, ownerIn(players, p.ownerHint), dueFromText(p.due).due, p.kind, nextAge(p))),
    ...actions.filter(isTodo).filter(hasOutcome).map((a) => item(a.outcome, a.owner, a.due, a.kind, actionAge(previous, a))),
  ].sort((a, b) => b.waited - a.waited);
}

export function buildNotes(view: NotesView, header: string, date: string): Notes {
  const votes = view.votes;
  const topics = view.topic !== null && !view.discussed.includes(view.topic.theme) ? [...view.discussed, view.topic.theme] : view.discussed;
  return {
    header: oneLine(header),
    date,
    purpose: oneLine(view.purpose) || null,
    mood: view.mood.kind === 'closed' ? view.mood.histogram : null,
    health: healthTotals(view.health),
    previous: view.previous.map(({ text, ownerHint, due, status }) => ({
      text: oneLine(text),
      detail: joined(ownerHint, due),
      status: status.kind === 'done' && status.dropped === true ? 'dropped' : status.kind,
      rescopedAs: status.kind === 'rescoped' ? { outcome: oneLine(status.outcome), detail: joined(status.ownerHint, status.due ?? '') } : null,
    })),
    columns: view.format.columns,
    themes: view.themes.map((t) => ({
      name: oneLine(t.name),
      votes: votes.kind === 'closed' ? (votes.tallies[t.id] ?? 0) : null,
      cards: byColumn(view.format, view.cards.filter((c) => c.theme === t.id)),
    })),
    ungrouped: byColumn(view.format, view.cards.filter((c) => c.theme === null)),
    discussed: topics.map((id) => ({
      name: oneLine(view.themes.find((t) => t.id === id)?.name ?? 'unknown'),
      note: oneLine(view.topicNotes[id] ?? '') || null,
    })),
    experiments: todos(view, 'experiment'),
    actions: todos(view, 'action'),
    insights: view.actions.filter((a) => a.kind === 'insight').map((a) => ({ outcome: oneLine(a.outcome), draft: a.stage === 'draft', link: oneLine(a.link) || null })),
    open: openItems(view),
    rating: view.rating.kind === 'closed' ? (view.rating.total ?? 'too few') : null,
    nextFacilitator: view.nextFacilitator === null ? null : oneLine(nameIn(view.players, view.nextFacilitator)),
  };
}

export const votesText = (n: number): string => `${n} ${n === 1 ? 'vote' : 'votes'}`;

const averageText = (t: Total): string => `${(t.sum / t.n).toFixed(1)} of 5`;

export const answersText = (a: Answers): string => (a === 'too few' ? 'too few answers' : `${averageText(a)} (${a.n} answers)`);

/**
 * One line per statement of a closed health check. It carries the sum, which the rounded average
 * alone cannot give back: setup reads these lines from last retro's notes (previous.ts).
 */
export const healthLines = (notes: Notes): string[] =>
  (notes.health ?? []).map(({ text, total }) => `${text}: ${total === 'too few' ? answersText(total) : `${averageText(total)} (${total.sum} from ${total.n} answers)`}`);

/** One line per experiment, then per action, whose confidence vote has closed. */
export const confidenceLines = (notes: Notes): string[] =>
  [...notes.experiments, ...notes.actions].flatMap((a) => (a.confidence === null ? [] : [`${a.outcome}: ${answersText(a.confidence)}`]));

/** What stands in for the actions when there are none. The paste skips either wording (previous.ts). */
export function noActionsText({ experiments, insights }: Notes): string {
  const n = insights.length;
  return experiments.length > 0 || n === 0 ? 'No actions agreed.' : `No actions or experiments, ${n} ${n === 1 ? 'insight' : 'insights'}.`;
}

const suffix = (detail: string): string => (detail === '' ? '' : ` (${detail})`);

export function previousText(p: NotesPrevious): string {
  const status = p.rescopedAs === null ? p.status : `rescoped as ${p.rescopedAs.outcome}${suffix(p.rescopedAs.detail)}`;
  return `${p.text}${suffix(p.detail)}: ${status}`;
}

/**
 * A numbered line, and the topic's note as a bullet indented to the line's text, which nests it in
 * Markdown. Its label keeps a note typed as "- a" or "# a" from starting a list or heading.
 */
function topicLines({ name, note }: NotesTopic, i: number): string[] {
  const marker = `${i + 1}. `;
  return [`${marker}${name}`, ...(note === null ? [] : [`${' '.repeat(marker.length)}- Note: ${note}`])];
}

const cardLine = (c: NotesCard): string => `- ${c.column.label}: ${c.text}`;

const actionTable = (actions: readonly NotesAction[]): string[] => [
  '| Outcome | Owner | Due | Link | Status |',
  '| --- | --- | --- | --- | --- |',
  ...actions.map((a) => `| ${[barCell(a.outcome), barCell(a.owner), barCell(a.due), barCell(a.link), a.status].join(' | ')} |`),
];

function section(title: string, body: readonly string[]): string[] {
  return [`## ${title}`, '', ...body, ''];
}

/**
 * `draft` marks notes saved before the retro is finished, and leaves out the empty drafts, as Finish would: a paste of the
 * file is refused over an action with no text. The title line stays as it is, since the paste knows the file by it (previous.ts).
 */
export function formatNotes(view: NotesView, header: string, date: string, draft = false): string {
  const notes = buildNotes(draft ? { ...view, actions: view.actions.filter(hasOutcome) } : view, header, date);
  const { mood } = notes;
  const cards = [
    ...notes.themes.flatMap((t) => [`### ${t.name}${t.votes === null ? '' : suffix(votesText(t.votes))}`, '', ...t.cards.map(cardLine), '']),
    ...(notes.ungrouped.length === 0 ? [] : ['### Ungrouped', '', ...notes.ungrouped.map(cardLine), '']),
  ];
  const confidence = confidenceLines(notes);
  const lines = [
    '# Retro notes',
    '',
    ...(draft ? ['Draft: the retro was not finished when these notes were saved.', ''] : []),
    ...(notes.header === '' ? [] : [notes.header, '']),
    `Date: ${notes.date}`,
    '',
    ...section('Purpose', [notes.purpose ?? 'Not set.']),
    ...(mood === null ? [] : section('Mood', MOODS.map((m) => `- ${MOOD_INFO[m].label}: ${mood[m]}`))),
    ...(notes.health === null ? [] : section('Health', healthLines(notes).map((line) => `- ${line}`))),
    ...section('Previous actions', notes.previous.length === 0 ? ['None.'] : notes.previous.map((p) => `- ${previousText(p)}`)),
    '## Themes',
    '',
    ...(cards.length === 0 ? ['No cards were revealed.', ''] : cards),
    ...section('Discussed', notes.discussed.length === 0 ? ['No topics discussed.'] : notes.discussed.flatMap(topicLines)),
    ...(notes.experiments.length === 0 ? [] : section('Experiments', actionTable(notes.experiments))),
    ...section('Actions', notes.actions.length === 0 ? [noActionsText(notes)] : actionTable(notes.actions)),
    ...(notes.insights.length === 0 ? [] : section('Insights', notes.insights.map((i) => `- ${i.outcome}${suffix(i.link ?? '')}${i.draft ? ' (draft)' : ''}`))),
    // Not a column of the table: setup reads that back as last retro's actions, by its five cells (previous.ts).
    ...(confidence.length === 0 ? [] : section('How sure we are it happens', confidence.map((line) => `- ${line}`))),
    ...(notes.rating === null ? [] : section('Worth the time', [answersText(notes.rating)])),
    ...section('Next facilitator', [notes.nextFacilitator ?? 'Not chosen.']),
    // Last, and no `## ` heading of its own: a site from before T91 stops at the section above and reads the tables.
    // A blank line apart, because Markdown runs neighbouring lines together.
    ...(notes.open.length === 0 ? [] : [CARRY_HEADING, '', ...notes.open.flatMap((i) => [formatCarry({ text: i.outcome, ownerHint: i.owner ?? NONE, due: i.due ?? NONE, kind: i.kind, waited: i.waited }), ''])]),
  ];
  return lines.join('\n').trimEnd() + '\n';
}

/** The notes printed for everyone at the summit, or null while the retro is not finished: before Finish, and while it is reopened. */
export function printedNotes(view: NotesView & Pick<PlayerView, 'finish' | 'phase'>): string | null {
  return view.phase !== 'done' || view.finish === null ? null : formatNotes(view, view.finish.header, notesDate(view.finish.at));
}

/** The same finished notes as data, for the styled report. Null whenever printedNotes is. */
export function finishedNotes(view: NotesView & Pick<PlayerView, 'finish' | 'phase'>): Notes | null {
  return view.phase !== 'done' || view.finish === null ? null : buildNotes(view, view.finish.header, notesDate(view.finish.at));
}
