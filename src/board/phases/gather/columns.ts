import type { MyCard, PlayerView, PublicCard } from '../../../retro/project';
import type { ColumnId, ColumnSpec } from '../../../retro/formats';
import type { CardId, CardRef } from '../../../retro/types';

export interface GatherColumn {
  readonly spec: ColumnSpec;
  /** View order: batch by batch, shuffled within each batch. */
  readonly revealed: readonly { readonly card: PublicCard; readonly own: CardRef | null }[];
  readonly drafts: readonly MyCard[];
  /** Other players' pending cards. A count only, never objects (D5). */
  readonly faceDown: number;
}

/** The room's columns in display order, each with what this viewer sees in it. */
export function gatherColumns(view: PlayerView): GatherColumn[] {
  const own = new Map<CardId, CardRef>();
  for (const c of view.myCards) if (c.ref.kind === 'revealed') own.set(c.ref.id, c.ref);
  const inColumn = (id: ColumnId) => (c: { readonly column: ColumnId }) => c.column === id;
  return view.format.columns.map((spec) => ({
    spec,
    revealed: view.cards.filter(inColumn(spec.id)).map((card) => ({ card, own: own.get(card.id) ?? null })),
    drafts: view.myCards.filter((c) => c.ref.kind === 'draft').filter(inColumn(spec.id)),
    faceDown: view.pending[spec.id] ?? 0,
  }));
}
