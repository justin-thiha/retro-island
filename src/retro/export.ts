// The wrap-up export: a plain-text action table ready to paste wherever the room
// keeps its actions. Pure, so the dock and T38's notes can both call it.

import type { PlayerView } from './project';
import { SUGGESTED_OWNER, type Action, type PlayerId } from './types';

type ExportView = Pick<PlayerView, 'actions' | 'players' | 'nextFacilitator'>;

/** Collapses every run of whitespace, newlines included, so a field stays on one line. */
export function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** A pipe inside a field would read as a column break. */
function field(text: string): string {
  return oneLine(text).replaceAll('|', '/');
}

/** The view omits removed players, so an owner who was removed after planting has no name. */
export function nameIn(players: ExportView['players'], id: PlayerId): string {
  return players.find((p) => p.id === id)?.name ?? 'unknown';
}

/** An action's owner as text: a player's name, or the suggested owner carried from last retro. Null when unowned. */
export function ownerName(players: ExportView['players'], a: Pick<Action, 'owner' | 'ownerHint'>): string | null {
  return a.owner === null ? null : a.owner === SUGGESTED_OWNER ? a.ownerHint : nameIn(players, a.owner);
}

export function formatExport(view: ExportView, header: string): string {
  const name = (id: PlayerId | null): string => (id === null ? '-' : field(nameIn(view.players, id)));
  const rows = view.actions.map((a) =>
    [
      field(a.outcome) || '-',
      field(ownerName(view.players, a) ?? '-'),
      a.due ?? (field(a.dueHint) || '-'),
      field(a.link) || '-',
      a.stage === 'planted' ? a.progress : 'draft',
    ].join(' | '),
  );
  const next = view.nextFacilitator === null ? 'not chosen' : name(view.nextFacilitator);
  // The header is one line with no bar too, so a paste of the export never reads it as a row.
  const head = field(header);
  return [
    ...(head === '' ? [] : [head]),
    ...(rows.length === 0 ? ['No actions agreed.'] : rows),
    `Next facilitator: ${next}`,
  ].join('\n');
}
