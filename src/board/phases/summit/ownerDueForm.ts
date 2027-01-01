// What the owner and due controls hold while someone fills them in, and the values they stand for.

import type { ActionDue, ActionOwner, PlayerId } from '../../../retro/types';

export interface OwnerDue {
  /** `team`, `outside`, `none`, or a player's id (twelve characters, so never one of those words). */
  readonly owner: string;
  readonly name: string;
  readonly due: ActionDue['kind'];
  readonly date: string;
}

export const DEFAULT_OWNER_DUE: OwnerDue = { owner: 'team', name: '', due: 'next-retro', date: '' };

export const fieldsOf = (owner: ActionOwner, due: ActionDue): OwnerDue => ({
  owner: owner.kind === 'player' ? owner.id : owner.kind,
  name: owner.kind === 'outside' ? owner.name : '',
  due: due.kind,
  date: due.kind === 'date' ? due.date : '',
});

/** The control still to fill in, or null when both owner and due are complete. */
export function unfilled(f: OwnerDue): 'owner-name' | 'due-date' | null {
  if (f.owner === 'outside' && f.name.trim() === '') return 'owner-name';
  return f.due === 'date' && f.date === '' ? 'due-date' : null;
}

export function ownerOf(f: OwnerDue): ActionOwner {
  switch (f.owner) {
    case 'team':
    case 'none':
      return { kind: f.owner };
    case 'outside':
      return { kind: 'outside', name: f.name.trim() };
    default:
      return { kind: 'player', id: f.owner as PlayerId };
  }
}

export const dueOf = (f: OwnerDue): ActionDue => (f.due === 'date' ? { kind: 'date', date: f.date } : { kind: f.due });

/** Only what differs from the saved action, so a save never undoes someone else's change to the other. */
export function ownerDuePatch(f: OwnerDue, saved: { readonly owner: ActionOwner; readonly due: ActionDue }): { owner?: ActionOwner; due?: ActionDue } {
  const was = fieldsOf(saved.owner, saved.due);
  const owner = ownerOf(f);
  const due = dueOf(f);
  const now = fieldsOf(owner, due);
  return {
    ...(now.owner !== was.owner || now.name !== was.name ? { owner } : {}),
    ...(now.due !== was.due || now.date !== was.date ? { due } : {}),
  };
}
