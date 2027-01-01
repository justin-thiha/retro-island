import { signpostAge } from '../../retro/carry';
import { dueText, NONE, ownerName } from '../../retro/ownerDue';
import { columnOf, type ColumnSpec } from '../../retro/formats';
import type { PlayerView } from '../../retro/project';
import type { Action, Author, OutcomeKind, PreviousAction, PrevStatus, Progress } from '../../retro/types';
import type { Interactable } from '../../world/aimTarget';

export interface CardPreview {
  readonly kind: 'card';
  readonly id: string;
  readonly column: ColumnSpec;
  readonly text: string;
  /** The viewer's own card before its reveal: nobody else can read it yet. */
  readonly onlyYou: boolean;
  /** Set only once the facilitator has revealed authors, and never on a draft. */
  readonly author: Author | null;
}

export interface FlagPreview {
  readonly kind: 'flag';
  readonly id: string;
  /** An insight stands as a lantern, and has no owner, due or progress. */
  readonly outcomeKind: OutcomeKind;
  readonly stage: Action['stage'];
  readonly outcome: string;
  readonly owner: string | null;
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
  readonly outcomeKind: PreviousAction['kind'];
  /** Retros it has waited. */
  readonly waited: number;
  readonly status: PrevStatus;
}

export type Preview = CardPreview | FlagPreview | SignpostPreview;

/**
 * Looks the aimed thing up in the view, so the preview can never show what the view does not hold.
 * Meshes carry only an id; every word shown comes from here.
 */
export function previewOf(view: PlayerView, aim: Interactable | null): Preview | null {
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
  if (draft) return { kind: 'card', id, column: columnOf(view.format, draft.column), text: draft.text, onlyYou: true, author: null };
  const card = view.cards.find((c) => c.id === id);
  if (card) return { kind: 'card', id, column: columnOf(view.format, card.column), text: card.text, onlyYou: false, author: card.author ?? null };
  return null;
}

function flagPreview(view: PlayerView, a: Action): FlagPreview {
  return {
    kind: 'flag',
    id: a.id,
    outcomeKind: a.kind,
    stage: a.stage,
    outcome: a.outcome,
    owner: ownerName(view.players, a.owner),
    due: dueText(a.due),
    link: a.link || null,
    progress: a.stage === 'planted' ? (a.progress ?? null) : null,
  };
}

/** A signpost's owner or due, null when there is none. */
export const said = (cell: string): string | null => (cell === NONE ? null : cell || null);

function signpostPreview(p: PreviousAction): SignpostPreview {
  return { kind: 'signpost', id: p.id, text: p.text, owner: said(p.ownerHint), due: said(p.due), outcomeKind: p.kind, waited: signpostAge(p), status: p.status };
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
