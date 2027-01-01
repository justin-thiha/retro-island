// What a flag's edit form holds, what it would send, and what is still unsaved in it.

import { dueText, ownerName } from '../../../retro/ownerDue';
import type { PlayerView } from '../../../retro/project';
import { isTodo } from '../../../retro/rules';
import type { Action, ActionPatch, OutcomeKind, Progress } from '../../../retro/types';
import type { Unsaved } from './layout';
import { DEFAULT_OWNER_DUE, dueOf, fieldsOf, ownerDuePatch, ownerOf, type OwnerDue } from './ownerDueForm';

export interface FlagFields {
  readonly kind: OutcomeKind;
  readonly outcome: string;
  readonly ownerDue: OwnerDue;
  readonly link: string;
  readonly progress: Progress;
}

/** What someone typed in a flag's form: the flag as the room holds it, and the fields. */
export interface FlagEdit {
  readonly action: Action;
  readonly fields: FlagFields;
}

export const flagFields = (a: Action): FlagFields => ({
  kind: a.kind,
  outcome: a.outcome,
  ownerDue: fieldsOf(a.owner, a.due),
  link: a.link,
  progress: (a.stage === 'planted' && a.progress) || 'not started',
});

/** The form on the flag as the room holds it now: what was changed here stays, and the rest follows the room. */
export function rebase(edit: FlagEdit, now: Action): FlagEdit {
  const { action, fields } = edit;
  if (action === now) return edit;
  const was = flagFields(action);
  const next = flagFields(now);
  const { owner, name, due, date } = fields.ownerDue;
  // An insight turned into an action here starts at the defaults, which nobody picked over someone else's owner and due.
  const picked = isTodo(action) || !isTodo(now) || JSON.stringify(fields.ownerDue) !== JSON.stringify(DEFAULT_OWNER_DUE);
  const ownerChanged = picked && (owner !== was.ownerDue.owner || name !== was.ownerDue.name);
  const dueChanged = picked && (due !== was.ownerDue.due || date !== was.ownerDue.date);
  return {
    action: now,
    fields: {
      kind: fields.kind !== was.kind ? fields.kind : next.kind,
      outcome: fields.outcome !== was.outcome ? fields.outcome : next.outcome,
      ownerDue: { ...next.ownerDue, ...(ownerChanged ? { owner, name } : {}), ...(dueChanged ? { due, date } : {}) },
      link: fields.link !== was.link ? fields.link : next.link,
      progress: fields.progress !== was.progress ? fields.progress : next.progress,
    },
  };
}

/** Only what differs from the saved flag. The room trims text, so spaces around it are no change. */
export function flagPatch(f: FlagFields, a: Action): ActionPatch {
  const insight = f.kind === 'insight';
  return {
    ...(f.outcome.trim() !== a.outcome ? { outcome: f.outcome.trim() } : {}),
    ...(f.link.trim() !== a.link ? { link: f.link.trim() } : {}),
    ...(f.kind !== a.kind ? { kind: f.kind } : {}),
    // Turned from an insight it starts at the defaults, so the form's own owner and due always go with it.
    ...(insight ? {} : isTodo(a) ? ownerDuePatch(f.ownerDue, a) : { owner: ownerOf(f.ownerDue), due: dueOf(f.ownerDue) }),
    ...(!insight && a.stage === 'planted' && f.progress !== a.progress ? { progress: f.progress } : {}),
  };
}

/** Whether the form holds something Save would send. A draft's status is not: the room takes it when the draft is planted. */
export const toSave = ({ action, fields }: FlagEdit): boolean => Object.keys(flagPatch(fields, action)).length > 0;

/** What closing the form now would lose, in words, or null when it holds nothing new. */
export function unsaved({ action, fields }: FlagEdit, players: PlayerView['players']): Unsaved | null {
  const patch = flagPatch(fields, action);
  const details = [
    patch.kind,
    patch.owner && (ownerName(players, patch.owner) ?? 'no owner'),
    patch.due && (dueText(patch.due) ?? 'no date'),
    patch.progress,
    patch.link === '' ? 'link removed' : patch.link,
  ];
  const named = details.filter((d) => !!d) as string[];
  return patch.outcome === undefined && named.length === 0 ? null : { outcome: fields.outcome, details: named };
}
