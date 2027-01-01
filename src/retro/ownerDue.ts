// An action's owner and due as text: how every view prints them, and how last retro's
// wording reads back. Printer and reader sit together so a paste of our own export keeps both.

import type { PlayerView } from './project';
import type { ActionDue, ActionOwner, PlayerId } from './types';

type Players = PlayerView['players'];

export const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const TEAM = 'the team';
export const NEXT_RETRO = 'next retro';
/** Nobody, or no date: what the export prints for a blank cell, and what a carry line reads back (carry.ts). */
export const NONE = '-';
const reads = (text: string, words: string) => text.toLowerCase() === words;

/** The view omits removed players, so an owner who was removed after planting has no name. */
export function nameIn(players: Players, id: PlayerId): string {
  return players.find((p) => p.id === id)?.name ?? 'someone who left';
}

/** Null for no owner. */
export function ownerName(players: Players, owner: ActionOwner): string | null {
  switch (owner.kind) {
    case 'team':
      return TEAM;
    case 'player':
      return nameIn(players, owner.id);
    case 'outside':
      return owner.name;
    case 'none':
      return null;
  }
}

/** Null for no due. */
export function dueText(due: ActionDue): string | null {
  return due.kind === 'date' ? due.date : due.kind === 'next-retro' ? NEXT_RETRO : null;
}

/** Blank or "the team" is the team, `-` nobody, anything else someone outside. */
export function ownerFromText(text: string): ActionOwner {
  const name = text.trim();
  if (name === NONE) return { kind: 'none' };
  return name === '' || reads(name, TEAM) ? { kind: 'team' } : { kind: 'outside', name };
}

/** Last retro's owner in this room: a name that exactly one player here goes by is that player, not someone outside. */
export function ownerIn(players: readonly { readonly id: PlayerId; readonly name: string }[], text: string): ActionOwner {
  const owner = ownerFromText(text);
  if (owner.kind !== 'outside') return owner;
  const [match, ...others] = players.filter((p) => reads(p.name.trim(), owner.name.toLowerCase()));
  return match !== undefined && others.length === 0 ? { kind: 'player', id: match.id } : owner;
}

/** Last retro's due. One that is neither a date nor "next retro" stays readable as dueHint. */
export function dueFromText(text: string): { readonly due: ActionDue; readonly dueHint: string } {
  if (text === NONE) return { due: { kind: 'none' }, dueHint: '' };
  if (DATE.test(text)) return { due: { kind: 'date', date: text }, dueHint: '' };
  return { due: { kind: 'next-retro' }, dueHint: reads(text, NEXT_RETRO) ? '' : text };
}
