// Which colour a card cube's body takes on this viewer's client (T49). Pure, so the
// rule that keeps D5 is unit-tested rather than trusted to each renderer.

import type { Colour } from '../../net/protocol';
import type { PlayerView } from '../../retro/project';
import type { Author } from '../../retro/types';
import { PRESETS } from '../character/preset';
import { PALETTE } from '../look/palette';

/** The cube body nobody's colour is shown on: the card paint from art/island/look.json. */
export const CARD_BODY = PALETTE.card;

/** A cube as the painter sees it: a draft or card id, and the author the view attributes it to, if any. */
export interface PaintedCube {
  readonly id: string;
  readonly author?: Author;
}

export type CubePainter = (cube: PaintedCube) => string;

/** The house-head preset colour for a player colour, or null for a colour no preset has. */
function presetColour(colour: string | undefined): string | null {
  return colour === undefined ? null : (PRESETS[colour as Colour]?.colour ?? null);
}

/**
 * The viewer's own cubes take the viewer's colour: their drafts, and after reveal-authors
 * the revealed cards myCards then lists. Any other cube takes its author's colour only when
 * the view attributes it, which the projection does only after reveal-authors. Everything else stays the card
 * paint. Reads nothing the view does not already hold, so it cannot leak an author.
 */
export function cubePainter(view: Pick<PlayerView, 'you' | 'players' | 'myCards'>): CubePainter {
  const own = new Set<string>(view.myCards.map((m) => m.ref.id));
  const mine = presetColour(view.players.find((p) => p.id === view.you.id)?.colour);
  return (cube) => (own.has(cube.id) ? mine : null) ?? presetColour(cube.author?.colour) ?? CARD_BODY;
}
