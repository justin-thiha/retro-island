import type { PlayerView } from '../../retro/project';
import type { Action, Author, Column, PreviousAction, PrevStatus, Progress } from '../../retro/types';
import type { Aim } from '../../world/aim';

export interface CardPreview {
  readonly kind: 'card';
  readonly id: string;
  readonly column: Column;
  readonly text: string;
  /** The viewer's own card before its reveal: nobody else can read it yet. */
  readonly onlyYou: boolean;
  /** Set only once the facilitator has revealed authors, and never on a draft. */
  readonly author: Author | null;
}

export interface FlagPreview {
  readonly kind: 'flag';
  readonly id: string;
  readonly stage: Action['stage'];
  readonly outcome: string;
  /** The owner's name, or a draft's owner hint while it has no owner; null when neither is set. */
  readonly owner: { readonly name: string; readonly hint: boolean } | null;
  readonly due: string | null;
  readonly link: string | null;
  readonly progress: Progress | null;
}

export interface SignpostPreview {
  readonly kind: 'signpost';
  readonly id: string;
  readonly text: string;
  readonly owner: string | null;
  readonly due: string | null;
  readonly status: PrevStatus;
}

export type Preview = CardPreview | FlagPreview | SignpostPreview;

/**
 * Looks the aimed thing up in the view, so the preview can never show what the view does not hold.
 * Meshes carry only an id; every word shown comes from here.
 */
export function previewOf(view: PlayerView, aim: Aim | null): Preview | null {
  switch (aim?.kind) {
    case 'card':
      return cardPreview(view, aim.id);
    case 'flag': {
      const action = view.actions.find((a) => a.id === aim.id);
      return action ? flagPreview(view, action) : null;
    }
    case 'signpost': {
      const prev = view.previous.find((p) => p.id === aim.id);
      return prev ? signpostPreview(prev) : null;
    }
    default:
      return null;
  }
}

function cardPreview(view: PlayerView, id: string): CardPreview | null {
  const draft = view.myCards.find((m) => m.ref.kind === 'draft' && m.ref.id === id);
  if (draft) return { kind: 'card', id, column: draft.column, text: draft.text, onlyYou: true, author: null };
  const card = view.cards.find((c) => c.id === id);
  if (card) return { kind: 'card', id, column: card.column, text: card.text, onlyYou: false, author: card.author ?? null };
  return null;
}

function flagPreview(view: PlayerView, a: Action): FlagPreview {
  const name = a.owner === null ? null : (view.players.find((p) => p.id === a.owner)?.name ?? 'someone who left');
  const owner = name !== null ? { name, hint: false } : a.ownerHint ? { name: a.ownerHint, hint: true } : null;
  return {
    kind: 'flag',
    id: a.id,
    stage: a.stage,
    outcome: a.outcome,
    owner,
    // A due carried from last retro that is not a date shows as last retro's words until a date is set.
    due: a.due || (a.dueHint === '' ? null : `${a.dueHint} (suggested)`),
    link: a.link || null,
    progress: a.stage === 'planted' ? a.progress : null,
  };
}

function signpostPreview(p: PreviousAction): SignpostPreview {
  return { kind: 'signpost', id: p.id, text: p.text, owner: p.ownerHint || null, due: p.due || null, status: p.status };
}

/** How long a preview outlives its last hit, so the ray grazing an edge does not flicker it. */
export const PREVIEW_LINGER_MS = 150;

/** The preview on screen, and when the aim last left it (null while it is still aimed at). */
export type Shown = { readonly preview: Preview; readonly missedAt: number | null } | null;

/**
 * Feed it on every aim change and once more when a linger runs out. A hit shows at once,
 * even over another target; a miss keeps the current preview until it has lingered.
 */
export function nextShown(shown: Shown, preview: Preview | null, now: number): Shown {
  if (preview) return { preview, missedAt: null };
  if (!shown) return null;
  if (shown.missedAt === null) return { preview: shown.preview, missedAt: now };
  return now - shown.missedAt < PREVIEW_LINGER_MS ? shown : null;
}
