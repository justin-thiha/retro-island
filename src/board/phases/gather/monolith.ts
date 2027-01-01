import type { ColumnId, ColumnSpec } from '../../../retro/formats';
import type { MyCard, PublicCard } from '../../../retro/project';
import type { CardId } from '../../../retro/types';

/** Pixels, matching gather.css: the row's side padding, the gap between stones, and the least a stone needs. */
const SIDE = 16;
const GAP = 20;
const STONE_MIN = 140;
const STACK_BELOW = 560;

/** Stones per row for `count` stones in a scene `width` px wide: stacked on a phone, else the fewest rows that fit, split evenly. */
export function monolithColumns(count: number, width: number): number {
  if (width < STACK_BELOW) return 1;
  const fit = Math.max(1, Math.floor((width - 2 * SIDE + GAP) / (STONE_MIN + GAP)));
  return Math.ceil(count / Math.ceil(count / fit));
}

const MAX_BLOCKS = 24;

/** Blocks to draw for a stepped count. The count line and the label stay exact. */
export const blocksDrawn = (count: number): number => Math.min(count, MAX_BLOCKS);

/** From motion.json's notes on the landing wobble. */
export const WOBBLE_MS = 400;

export interface RevealTiming {
  readonly gapMs: number;
  readonly maxTotalMs: number;
  readonly flipMs: number;
}

/**
 * When each card starts its flip: columns in board order, the server's order within a column, and
 * one gap for all of them that shrinks so the last flip still ends by `maxTotalMs`. Nothing but
 * position goes in (D5).
 */
export function revealPlan(
  cards: readonly Pick<PublicCard, 'id' | 'column'>[],
  columns: readonly Pick<ColumnSpec, 'id'>[],
  { gapMs, maxTotalMs, flipMs }: RevealTiming,
): readonly { readonly id: CardId; readonly delayMs: number }[] {
  const order = columns.flatMap(({ id }) => cards.filter((c) => c.column === id));
  const gap = Math.min(gapMs, (maxTotalMs - flipMs) / Math.max(1, order.length - 1));
  return order.map(({ id }, i) => ({ id, delayMs: i * gap }));
}

/** An editor open on one of the viewer's cards, by the card's id. */
export interface OpenEdit {
  readonly column: ColumnId;
  readonly text: string;
}
export type OpenEdits = ReadonlyMap<string, OpenEdit>;
/** An editor whose card has gone, with what was typed in it and never saved. */
export interface LostEdit extends OpenEdit {
  readonly id: string;
}

/**
 * Splits the open editors by whether the viewer still holds their card: those that stay open, and the
 * text lost with the rest. An editor left blank or as it was saved loses nothing.
 */
export function settleEdits(edits: OpenEdits, before: readonly MyCard[], now: readonly MyCard[]): { readonly open: OpenEdits; readonly lost: readonly LostEdit[] } {
  const saved = new Map<string, string>(before.map((c) => [c.ref.id, c.text]));
  const held = new Set<string>(now.map((c) => c.ref.id));
  const entries = [...edits];
  return {
    open: new Map(entries.filter(([id]) => held.has(id))),
    lost: entries.filter(([id, { text }]) => !held.has(id) && !['', saved.get(id)].includes(text.trim())).map(([id, edit]) => ({ id, ...edit })),
  };
}
