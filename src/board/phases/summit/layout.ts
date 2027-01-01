// Where each flag stands on the summit, and what a Finish would leave behind. Pure, so both are tested.

const PHONE = 592;
const WIDE = 1100;
/** The scene never spreads its flags wider than this. */
const MOST = 1320;
/** Stems in px, in turn. By index only, so a height never says whose flag it is or how much it says. */
const STEMS = [40, 54, 40, 46, 54, 40, 40, 54] as const;

/** How many flags stand side by side in `width` px. */
export function flagsPerRow(width: number): number {
  if (width <= PHONE) return 2;
  const [flag, gap] = width < WIDE ? [208, 16] : [236, 24];
  return Math.max(2, Math.floor((Math.min(width, MOST) + gap) / (flag + gap)));
}

/** Each flag's terrace, counted from the top, and its stem height. */
export function terraces(count: number, width: number): readonly { readonly row: number; readonly stem: number }[] {
  const perRow = flagsPerRow(width);
  return Array.from({ length: count }, (_, i) => ({ row: Math.floor(i / perRow), stem: STEMS[i % STEMS.length]! }));
}

export interface Unsaved {
  readonly outcome: string;
  /** What else was changed on the form, as words. */
  readonly details: readonly string[];
}

/** What a Finish would leave behind: the capture box's text and each unsaved edit's changes, to show as "Not planted". */
export function unplanted(capture: string, edits: readonly Unsaved[]): string[] {
  const changed = edits.map((e) => [e.outcome.trim(), e.details.length ? `(${e.details.join(', ')})` : ''].filter(Boolean).join(' '));
  return [capture.trim(), ...changed].filter((text) => text !== '');
}
