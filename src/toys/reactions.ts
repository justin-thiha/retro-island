// Quick reactions (T68). A press goes to one place: over the sender's head, which names them, or into
// the board's count, which does not. One press doing both would tie a person to a card (D5).
import type { CardId, RetroState, ThemeId } from '../retro/types';

export const REACTIONS = ['wave', 'clap', 'plusOne', 'laugh', 'thinking', 'heart'] as const;
export type Reaction = (typeof REACTIONS)[number];
export const isReaction = (v: unknown): v is Reaction => (REACTIONS as readonly unknown[]).includes(v);

export const REACTION_FACE: Readonly<Record<Reaction, { readonly glyph: string; readonly label: string }>> = {
  wave: { glyph: '👋', label: 'Wave' },
  clap: { glyph: '👏', label: 'Clap' },
  plusOne: { glyph: '👍', label: 'Plus one' },
  laugh: { glyph: '😂', label: 'Laugh' },
  thinking: { glyph: '🤔', label: 'Thinking' },
  heart: { glyph: '❤️', label: 'Heart' },
};

/** The room takes one reaction per player in this long. */
export const REACTION_GAP_MS = 1000;
/** The board's count moves in steps this long, as the pending card counts do: a live one could be matched to whoever was not walking or waving right then (D5). */
export const REACTION_STEP_MS = 5000;
/** How long one stays over the head. */
export const REACTION_SHOWN_MS = 2500;

/** What the board's count is about. */
export type ReactionTarget = { readonly kind: 'topic'; readonly theme: ThemeId } | { readonly kind: 'crystal'; readonly card: CardId };

export interface ReactionCounts {
  readonly target: ReactionTarget;
  readonly counts: Readonly<Partial<Record<Reaction, number>>>;
}

/**
 * The running topic, or else the card on the crystal. Reads the room's state and a player's view alike:
 * the state keeps a topic after the retro leaves the vote, where no view shows it.
 */
export function reactionTarget({ phase, topic, crystal }: Pick<RetroState, 'phase' | 'topic' | 'crystal'>): ReactionTarget | null {
  if (phase === 'vote' && topic !== null) return { kind: 'topic', theme: topic.theme };
  return crystal === null ? null : { kind: 'crystal', card: crystal };
}

export function sameTarget(a: ReactionTarget | null, b: ReactionTarget | null): boolean {
  if (a === null || b === null) return a === b;
  return a.kind === 'topic' ? b.kind === 'topic' && a.theme === b.theme : b.kind === 'crystal' && a.card === b.card;
}

export const sameReactions = (a: ReactionCounts | null, b: ReactionCounts | null): boolean =>
  a === b || (a !== null && b !== null && sameTarget(a.target, b.target) && REACTIONS.every((r) => a.counts[r] === b.counts[r]));
