import type { ReactNode } from 'react';
import { NONE } from '../../../retro/ownerDue';
import type { PreviousAction, PrevStatus } from '../../../retro/types';
import { PALETTE } from '../../../world/look/palette';

/** What each mark button is called in `data-signpost-action`. */
export type Action = 'done' | 'carried' | 'rescope' | 'dropped';

const STATUS_LABEL: Record<PrevStatus['kind'], string> = {
  open: 'Not marked yet',
  done: 'Done',
  carried: 'Still relevant',
  rescoped: 'Re-scoped',
};

/** An experiment is asked whether it worked, so its marks say what became of it. */
const EXPERIMENT_LABEL: Record<PrevStatus['kind'], string> = { ...STATUS_LABEL, done: 'Now a habit', carried: 'Kept going' };

const isDropped = (status: PrevStatus): boolean => status.kind === 'done' && status.dropped === true;

export function statusLabel({ kind, status }: Pick<PreviousAction, 'kind' | 'status'>): string {
  if (isDropped(status)) return 'Dropped';
  return (kind === 'experiment' ? EXPERIMENT_LABEL : STATUS_LABEL)[status.kind];
}

export const KIND_LABEL: Record<PreviousAction['kind'], string> = { action: 'Action', experiment: 'Experiment' };

interface Choice {
  readonly action: Action;
  readonly label: string;
  /** What the button marks the post as; Re-scope opens its form instead. */
  readonly status: Exclude<PrevStatus, { kind: 'open' | 'rescoped' }> | null;
}

/** The marks a post offers: what became of an action, or whether an experiment worked. */
export const CHOICES: Readonly<Record<PreviousAction['kind'], readonly Choice[]>> = {
  action: [
    { action: 'done', label: 'Done', status: { kind: 'done' } },
    { action: 'carried', label: 'Still relevant', status: { kind: 'carried' } },
    { action: 'rescope', label: 'Re-scope', status: null },
  ],
  experiment: [
    { action: 'carried', label: 'Keep it', status: { kind: 'carried' } },
    { action: 'dropped', label: 'Drop it', status: { kind: 'done', dropped: true } },
    { action: 'done', label: 'Make it a habit', status: { kind: 'done' } },
  ],
};

/** The button a post's mark came from, or null while it has none. */
export const actionOf = (status: PrevStatus): Action | null => {
  if (status.kind === 'open') return null;
  if (status.kind === 'rescoped') return 'rescope';
  return isDropped(status) ? 'dropped' : status.kind;
};

const ICON: Record<Action, ReactNode> = {
  done: <path d="M4 13L10 19 21 5" fill="none" strokeWidth="4" />,
  carried: (
    <>
      <path d="M5 22V3" strokeWidth="3" />
      <path d="M6 4H20L16 9 20 14H6Z" fill={PALETTE.flag} strokeWidth="2.5" />
    </>
  ),
  dropped: <path d="M5 5L19 19M19 5L5 19" fill="none" strokeWidth="4" />,
  rescope: <path d="M3 21L5 15 16 4 21 9 10 20Z" fill={PALETTE.candyYellow} strokeWidth="2.5" />,
};

export const MarkIcon = ({ action }: { action: Action | null }) =>
  action === null ? null : (
    <svg className="mark-icon" viewBox="0 0 24 24" aria-hidden="true">
      {ICON[action]}
    </svg>
  );

/** An owner or due from last retro, or what to say when it was left out. */
export const said = (cell: string | null, none: string): string => (cell === null || cell === '' || cell === NONE ? none : cell);

/** After a re-scope a post shows its new wording, owner and date, not last retro's. */
export const wording = ({ text, status }: PreviousAction): string => (status.kind === 'rescoped' ? status.outcome : text);

export const ownerAndDue = ({ ownerHint, due, status }: PreviousAction): string => {
  const shown = status.kind === 'rescoped' ? status : { ownerHint, due };
  return `${said(shown.ownerHint, 'No owner')} · ${said(shown.due, 'No date')}`;
};
