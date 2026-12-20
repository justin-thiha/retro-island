import type { MyCard, PlayerView, PublicCard } from '../../../retro/project';
import type { CardId, CardRef, Column } from '../../../retro/types';

export interface GatherColumn {
  /** View order: batch by batch, shuffled within each batch. */
  readonly revealed: readonly { readonly card: PublicCard; readonly own: CardRef | null }[];
  readonly drafts: readonly MyCard[];
  /** Other players' pending cards. A count only, never objects (D5). */
  readonly faceDown: number;
}

export function gatherColumns(view: PlayerView): Record<Column, GatherColumn> {
  const own = new Map<CardId, CardRef>();
  for (const c of view.myCards) if (c.ref.kind === 'revealed') own.set(c.ref.id, c.ref);
  const column = (col: Column): GatherColumn => ({
    revealed: view.cards.filter((c) => c.column === col).map((card) => ({ card, own: own.get(card.id) ?? null })),
    drafts: view.myCards.filter((c) => c.ref.kind === 'draft' && c.column === col),
    faceDown: view.pending[col],
  });
  return { well: column('well'), improve: column('improve'), ask: column('ask') };
}
