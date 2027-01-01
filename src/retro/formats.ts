// The retro formats a facilitator can pick (T82). A room's state carries its format's columns
// whole, so a record or a view describes itself and nothing downstream looks one up here.

/** A key of `columns` in art/island/look.json, which holds the colours themselves. */
export type ColumnColour = 'green' | 'coral' | 'blue' | 'sun' | 'plum';

interface FormatRow {
  readonly name: string;
  /** Three to five, in display order. The meadow has a monolith layout for each count. */
  readonly columns: readonly { readonly id: string; readonly label: string; readonly question: string; readonly colour: ColumnColour }[];
}

export const FORMATS = {
  // Its column ids are in records and on the wire from before formats existed.
  classic: {
    name: 'Went well, to improve, questions',
    columns: [
      { id: 'well', label: 'Went well', question: 'What went well?', colour: 'green' },
      { id: 'improve', label: 'To improve', question: 'What could be improved?', colour: 'coral' },
      { id: 'ask', label: 'Questions', question: 'What questions remain?', colour: 'blue' },
    ],
  },
  startStopContinue: {
    name: 'Start, stop, continue',
    columns: [
      { id: 'start', label: 'Start', question: 'What should we start doing?', colour: 'green' },
      { id: 'stop', label: 'Stop', question: 'What should we stop doing?', colour: 'coral' },
      { id: 'continue', label: 'Continue', question: 'What should we keep doing?', colour: 'blue' },
    ],
  },
  fourLs: {
    name: '4Ls',
    columns: [
      { id: 'liked', label: 'Liked', question: 'What did we like?', colour: 'green' },
      { id: 'learned', label: 'Learned', question: 'What did we learn?', colour: 'blue' },
      { id: 'lacked', label: 'Lacked', question: 'What did we lack?', colour: 'coral' },
      { id: 'longedFor', label: 'Longed for', question: 'What did we long for?', colour: 'sun' },
    ],
  },
  madSadGlad: {
    name: 'Mad, sad, glad',
    columns: [
      { id: 'mad', label: 'Mad', question: 'What made us mad?', colour: 'coral' },
      { id: 'sad', label: 'Sad', question: 'What made us sad?', colour: 'blue' },
      { id: 'glad', label: 'Glad', question: 'What made us glad?', colour: 'green' },
    ],
  },
  sailboat: {
    name: 'Sailboat',
    columns: [
      { id: 'wind', label: 'Wind', question: 'What pushed us forward?', colour: 'green' },
      { id: 'anchor', label: 'Anchor', question: 'What held us back?', colour: 'coral' },
      { id: 'rocks', label: 'Rocks', question: 'What risks are ahead?', colour: 'sun' },
      { id: 'island', label: 'Island', question: 'Where are we heading?', colour: 'blue' },
    ],
  },
  starfish: {
    name: 'Starfish',
    columns: [
      { id: 'keep', label: 'Keep', question: 'What should we keep doing?', colour: 'green' },
      { id: 'more', label: 'More of', question: 'What should we do more of?', colour: 'blue' },
      { id: 'less', label: 'Less of', question: 'What should we do less of?', colour: 'sun' },
      { id: 'stop', label: 'Stop', question: 'What should we stop doing?', colour: 'coral' },
      { id: 'start', label: 'Start', question: 'What should we start doing?', colour: 'plum' },
    ],
  },
} as const satisfies Readonly<Record<string, FormatRow>>;

export type FormatId = keyof typeof FORMATS;
/** Every column id of every format. Two formats may share one: a room only ever holds its own format's. */
export type ColumnId = (typeof FORMATS)[FormatId]['columns'][number]['id'];

export interface ColumnSpec {
  readonly id: ColumnId;
  readonly label: string;
  readonly question: string;
  readonly colour: ColumnColour;
}

export interface Format {
  readonly id: FormatId;
  readonly columns: readonly ColumnSpec[];
}

export const FORMAT_IDS = Object.keys(FORMATS) as readonly FormatId[];
export const COLUMN_IDS: readonly ColumnId[] = [...new Set(FORMAT_IDS.flatMap((id) => FORMATS[id].columns.map((c) => c.id)))];

export const formatOf = (id: FormatId): Format => ({ id, columns: FORMATS[id].columns });

/** Cards per column. Holds every column of the room's format, zeros included, and no other. */
export type ColumnCounts = Readonly<Partial<Record<ColumnId, number>>>;

export const emptyCounts = (format: Format): Partial<Record<ColumnId, number>> => Object.fromEntries(format.columns.map((c) => [c.id, 0]));

export const totalCount = (counts: ColumnCounts): number => Object.values(counts).reduce((sum, n) => sum + n, 0);

/** Throws on a column the format lacks, which card/add never lets a card have. */
export function columnOf(format: Format, id: ColumnId): ColumnSpec {
  const column = format.columns.find((c) => c.id === id);
  if (column === undefined) throw new Error(`format ${format.id} has no column ${id}`);
  return column;
}
