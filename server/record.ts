// The one value a room persists, under one storage key, so a write is atomic
// and replaying it converges. Tokens never reach it: a room ID is derived from
// the facilitator token and a PlayerId from the player token.

import { initialState } from '../src/retro/initial';
import { initialsFromName } from '../src/retro/rules';
import type { Action, Initials, Player, RetroState } from '../src/retro/types';

export const RECORD_KEY = 'room';

export interface RoomRecord {
  readonly v: 1;
  readonly createdAt: number;
  readonly retro: RetroState;
  readonly grabbing?: 'off';
}

/** A JSON string, so the format is ours rather than structured clone's and its size is checkable. */
export function encodeRecord(record: RoomRecord): string {
  return JSON.stringify(record);
}

/**
 * Shallow-checked, then trusted: only this room wrote it. An unknown version
 * throws, so onStart fails loudly instead of treating a live room as empty.
 * A v1 record saved before T36 lacks the pending snapshot, the authors latch and
 * player initials; one saved before T63 lacks the plan, the vote rules and each
 * action's dueHint. They are filled here with the values the room ran on then. The additions are purely additive, so
 * the version stays 1 and a build from before T36 still reads what this one saves.
 */
export function decodeRecord(raw: string): RoomRecord {
  const value: unknown = JSON.parse(raw);
  if (typeof value !== 'object' || value === null) throw new Error('room record is not an object');
  const r = value as Record<string, unknown>;
  if (r.v !== 1) throw new Error(`room record version ${String(r.v)} is unknown`);
  if (typeof r.createdAt !== 'number' || !Number.isFinite(r.createdAt)) throw new Error('room record has no createdAt');
  if (typeof r.retro !== 'object' || r.retro === null || !Array.isArray((r.retro as Record<string, unknown>).players)) {
    throw new Error('room record has no retro state');
  }
  // Defaults fill fields added since the record was written (finish, crystal, the T36 latch and snapshot, the T63 plan and rules), so a live room survives a deploy.
  const retro = upgrade({ ...initialState(), ...(r.retro as StoredRetro) });
  return {
    v: 1,
    createdAt: r.createdAt,
    retro,
    ...(r.grabbing === 'off' ? { grabbing: 'off' as const } : {}),
  };
}

/** A record saved before T36: its players carry no initials. Before T63: its actions carry no dueHint. */
type StoredRetro = Omit<RetroState, 'players' | 'actions'> & {
  readonly players: readonly (Omit<Player, 'initials'> & { readonly initials?: Initials })[];
  readonly actions: readonly (Omit<Action, 'dueHint'> & { readonly dueHint?: string })[];
};

/** A player saved before T36 gets the initials its name would have prefilled at join; an action saved before T63 kept no due text. */
function upgrade(retro: StoredRetro): RetroState {
  return {
    ...retro,
    players: retro.players.map((p) => ({ ...p, initials: p.initials ?? initialsFromName(p.name) })),
    actions: retro.actions.map((a): Action => ({ ...a, dueHint: a.dueHint ?? '' }) as Action),
  };
}
