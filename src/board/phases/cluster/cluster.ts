import type { PlayerView, PublicCard } from '../../../retro/project';
import { LIMITS } from '../../../retro/rules';
import type { CardId, PlayerEvent, ThemeId } from '../../../retro/types';

/** Where a card can be put, by picking it up or by dragging it. */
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

/** What placing a card sends. */
export type DropEvent = Extract<PlayerEvent, { type: 'card/assign' | 'theme/create' }>;

/** The event a drop means, or null when it would change nothing. */
export function dropEvent(view: PlayerView, card: CardId, target: DropTarget): DropEvent | null {
  const moving = view.cards.find((c) => c.id === card);
  if (moving === undefined) return null;
  const assign = (theme: ThemeId | null): DropEvent | null =>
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

/** Every move a held card can make, labelled for the control that makes it. Each goes through dropEvent. */
export function holdTargets(view: PlayerView, card: CardId): MoveOption[] {
  const moving = view.cards.find((c) => c.id === card);
  if (moving === undefined) return [];
  const themes = view.themes
    .filter((t) => t.id !== moving.theme)
    .map((t): MoveOption => ({ label: `Put the card in ${t.name}`, target: { kind: 'theme', id: t.id } }));
  const loose: MoveOption[] = moving.theme === null ? [] : [{ label: 'Back to beach', target: { kind: 'loose' } }];
  const own: MoveOption[] = alone(view, moving) ? [] : [{ label: 'New theme', target: { kind: 'new' } }];
  const pairs = view.cards
    .filter((c) => c.theme === null && c.id !== card)
    .map((c): MoveOption => ({ label: `Pair with this: ${c.text}`, target: { kind: 'card', id: c.id } }));
  return [...themes, ...loose, ...own, ...pairs];
}

/** The theme a number key means: the nth theme in view order for "1" to "9", else null. */
export function themeForKey(view: PlayerView, key: string): ThemeId | null {
  return /^[1-9]$/.test(key) ? (view.themes[Number(key) - 1]?.id ?? null) : null;
}

/** Islet scale from its card count. Flat from five cards, so a big theme does not look more important. */
export function isletScale(cards: number): number {
  return 0.5 + Math.min(cards, 5) * 0.1;
}

export interface Flight {
  readonly card: CardId;
  readonly from: ThemeId | null;
  readonly to: ThemeId | null;
}

/** More cards than this changing at once is a reconnect or a big merge, not a move to follow by eye. */
const MOST_FLIGHTS = 6;

/** The cards whose theme changed between two views. */
export function flights(before: PlayerView, after: PlayerView): Flight[] {
  const was = new Map(before.cards.map((c) => [c.id, c.theme]));
  const moved = after.cards.flatMap((c): Flight[] => {
    const from = was.get(c.id);
    return from === undefined || from === c.theme ? [] : [{ card: c.id, from, to: c.theme }];
  });
  return moved.length > MOST_FLIGHTS ? [] : moved;
}
