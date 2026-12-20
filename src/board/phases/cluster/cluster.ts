import type { PlayerView, PublicCard } from '../../../retro/project';
import { LIMITS } from '../../../retro/rules';
import type { CardId, PlayerEvent, ThemeId } from '../../../retro/types';

/** Where a card was dropped, by drag or by the "Move to" menu. */
export type DropTarget =
  | { readonly kind: 'card'; readonly id: CardId }
  | { readonly kind: 'theme'; readonly id: ThemeId }
  | { readonly kind: 'loose' }
  /** A theme of its own, holding only the moved card. */
  | { readonly kind: 'new' };

export interface MoveOption {
  readonly label: string;
  readonly target: DropTarget;
}

export interface ClusterGroups {
  /** Theme creation order. */
  readonly themes: readonly { readonly id: ThemeId; readonly name: string; readonly cards: readonly PublicCard[] }[];
  readonly loose: readonly PublicCard[];
}

export function clusterGroups(view: PlayerView): ClusterGroups {
  return {
    themes: view.themes.map((t) => ({ id: t.id, name: t.name, cards: view.cards.filter((c) => c.theme === t.id) })),
    loose: view.cards.filter((c) => c.theme === null),
  };
}

/** `Theme N` with N one past the theme count, skipping any name already taken. */
export function defaultThemeName(view: PlayerView): string {
  const taken = new Set(view.themes.map((t) => t.name));
  let n = view.themes.length + 1;
  while (taken.has(`Theme ${n}`)) n++;
  return `Theme ${n}`.slice(0, LIMITS.shortText);
}

/** The event a drop means, or null when it would change nothing. */
export function dropEvent(view: PlayerView, card: CardId, target: DropTarget): PlayerEvent | null {
  const moving = view.cards.find((c) => c.id === card);
  if (moving === undefined) return null;
  const assign = (theme: ThemeId | null): PlayerEvent | null =>
    moving.theme === theme ? null : { type: 'card/assign', card, theme };
  switch (target.kind) {
    case 'loose':
      return assign(null);
    case 'new':
      return alone(view, moving) ? null : { type: 'theme/create', name: defaultThemeName(view), cards: [card] };
    case 'theme':
      return view.themes.some((t) => t.id === target.id) ? assign(target.id) : null;
    case 'card': {
      const onto = view.cards.find((c) => c.id === target.id);
      if (onto === undefined || onto.id === card) return null;
      if (onto.theme !== null) return assign(onto.theme);
      return { type: 'theme/create', name: defaultThemeName(view), cards: [onto.id, card] };
    }
  }
}

/** True when the card already is the only card of its theme, so a new theme would change nothing. */
function alone(view: PlayerView, card: PublicCard): boolean {
  return card.theme !== null && view.cards.every((c) => c.id === card.id || c.theme !== card.theme);
}

/** Every move the keyboard menu offers for `card`; each goes through dropEvent like a drag. */
export function moveOptions(view: PlayerView, card: CardId): MoveOption[] {
  const moving = view.cards.find((c) => c.id === card);
  if (moving === undefined) return [];
  const themes = view.themes
    .filter((t) => t.id !== moving.theme)
    .map((t): MoveOption => ({ label: t.name, target: { kind: 'theme', id: t.id } }));
  const loose: MoveOption[] = moving.theme === null ? [] : [{ label: 'No theme', target: { kind: 'loose' } }];
  const own: MoveOption[] = alone(view, moving) ? [] : [{ label: 'New theme', target: { kind: 'new' } }];
  const pairs = view.cards
    .filter((c) => c.theme === null && c.id !== card)
    .map((c): MoveOption => ({ label: `New theme with: ${c.text}`, target: { kind: 'card', id: c.id } }));
  return [...themes, ...loose, ...own, ...pairs];
}
