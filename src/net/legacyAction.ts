// The action shape from before T88: `owner` was a player id, 'suggested' (the person
// named in ownerHint) or null, and `due` a string or null. Rooms saved then are read
// here (server/record.ts), and the wire still speaks it (protocol.ts): a site built
// before T88 renders `due` as text, so an object there would crash it.
//
// The outcome kind (T90) crosses beside it. A page from before T90 ignores the kind and prints
// the progress of every planted action, so a planted insight is sent with 'not started' and
// fromLegacy takes it off again.
//
// To remove: once the site is deployed with T88, delete
// toLegacy, upgradeEvent and their uses in protocol.ts (withActions too, a release later, when
// no client can meet a server that still sends the old shape). fromLegacy goes from record.ts
// once rooms saved before T90 have expired (a day), and this file with it.

import { NEXT_RETRO, ownerFromText, TEAM } from '../retro/ownerDue';
import { asInsight } from '../retro/rules';
import type { Action, ActionDue, ActionOwner, OutcomeKind, PlayerId, Progress, Todo } from '../retro/types';
import { isFields } from './codec';

const SUGGESTED = 'suggested';

interface LegacyFields {
  readonly owner: PlayerId | typeof SUGGESTED | null;
  readonly ownerHint: string;
  readonly due: string | null;
}

/** An action from either side of T88. One saved before T63 has no dueHint, and one saved before T90 no kind. */
export type AnyAction = Pick<Action, 'id' | 'outcome' | 'link' | 'from'> & {
  readonly kind?: OutcomeKind;
  readonly stage: Action['stage'];
  readonly progress?: Progress;
  readonly owner: ActionOwner | LegacyFields['owner'];
  readonly ownerHint?: string;
  readonly due: ActionDue | LegacyFields['due'];
  readonly dueHint?: string;
};

/** Reads either shape. `blank` is what a missing owner and a missing due mean where the action came from. */
export function fromLegacy({ owner, ownerHint = '', due, kind = 'action', stage, progress = 'not started', ...rest }: AnyAction, blank: Pick<Todo, 'owner' | 'due'>): Action {
  if (kind === 'insight') return asInsight({ ...rest, stage });
  const todo: Omit<Todo, 'stage'> = {
    ...rest,
    kind,
    dueHint: rest.dueHint ?? '',
    owner:
      owner === null || owner === SUGGESTED
        ? ownerHint.trim() === '' ? blank.owner : ownerFromText(ownerHint)
        : typeof owner === 'string' ? { kind: 'player', id: owner } : owner,
    due: due === null ? blank.due : typeof due === 'string' ? dueFromLegacy(due) : due,
  };
  return stage === 'planted' ? { ...todo, stage, progress } : { ...todo, stage };
}

const dueFromLegacy = (due: string): ActionDue => (due === NEXT_RETRO ? { kind: 'next-retro' } : { kind: 'date', date: due });

function legacyOwner(owner: ActionOwner): Pick<LegacyFields, 'owner' | 'ownerHint'> {
  switch (owner.kind) {
    case 'team':
      return { owner: SUGGESTED, ownerHint: TEAM };
    case 'player':
      return { owner: owner.id, ownerHint: '' };
    case 'outside':
      return { owner: SUGGESTED, ownerHint: owner.name };
    case 'none':
      return { owner: null, ownerHint: '' };
  }
}

/** Loses nothing: fromLegacy with a blank of none gives the same action back. */
export function toLegacy(a: Action): AnyAction & LegacyFields {
  const due: ActionDue = a.due;
  return {
    ...a,
    ...(a.stage === 'planted' ? { progress: a.progress ?? 'not started' } : {}),
    ...legacyOwner(a.owner),
    due: due.kind === 'date' ? due.date : due.kind === 'next-retro' ? NEXT_RETRO : null,
  };
}

/** An action/edit from a site built before T88, as its new patch. Anything else is returned as it came. */
export function upgradeEvent(event: unknown): unknown {
  if (!isFields(event) || event.type !== 'action/edit' || !isFields(event.patch)) return event;
  const { owner, due, ...patch } = event.patch;
  return {
    ...event,
    patch: {
      ...patch,
      // That site sends 'suggested' only for the owner the action already has.
      ...(owner === undefined || owner === SUGGESTED
        ? {}
        : { owner: owner === null ? { kind: 'none' } : typeof owner === 'string' ? { kind: 'player', id: owner } : owner }),
      ...(due === undefined
        ? {}
        : { due: due === null || due === '' ? { kind: 'none' } : typeof due === 'string' ? dueFromLegacy(due) : due }),
    },
  };
}
