// The one value a room persists, under one storage key, so a write is atomic
// and replaying it converges. Tokens never reach it: a room ID is derived from
// the facilitator token and a PlayerId from the player token.

import { fromLegacy, type AnyAction } from '../src/net/legacyAction';
import { isPlayerId } from '../src/net/protocol';
import type { ColumnId } from '../src/retro/formats';
import { initialState } from '../src/retro/initial';
import { initialsFromName, NEW_ITEM } from '../src/retro/rules';
import type { Initials, Player, PlayerId, PreviousAction, RetroState } from '../src/retro/types';
import { DEFAULT_EXTRAS, EXTRAS, type Extras, extrasDiff } from '../src/toys/extras';

export const RECORD_KEY = 'room';

export interface RoomRecord {
  readonly v: 1;
  readonly createdAt: number;
  readonly retro: RetroState;
  /** The room's whole set (T67). Stored as only the extras that differ from DEFAULT_EXTRAS, and absent when none do. */
  readonly extras: Extras;
  /** Everyone who has claimed with the facilitator link (T65). A handover adds nobody. Server only. */
  readonly claimants: readonly PlayerId[];
  /** A browser's own derived id to the player it resumed through the link (T65). Server only. */
  readonly resumed: Readonly<Record<PlayerId, PlayerId>>;
}

/** A JSON string, so the format is ours rather than structured clone's and its size is checkable. */
export function encodeRecord({ extras, ...rest }: RoomRecord): string {
  const diff = extrasDiff(extras);
  return JSON.stringify(Object.keys(diff).length ? { ...rest, extras: diff } : rest);
}

/**
 * Shallow-checked, then trusted: only this room wrote it. An unknown version
 * throws, so onStart fails loudly instead of treating a live room as empty.
 * A v1 record saved before T36 lacks the pending snapshot, the authors latch and
 * player initials; one saved before T63 lacks the plan, the vote rules and each
 * action's dueHint; one saved before T85 lacks the topic notes; one saved before T84 lacks
 * the confidence votes and the rating, which load open and empty. They are filled here with the
 * values the room ran on then, and the version stays 1. One saved before T88 holds each action's owner and due as a string or null, converted here; a build from before T88 cannot
 * show the actions this one saves. One saved before T65 has no claimants or resumed: nobody has claimed yet as far
 * as it knows, so the next claim is the first. One saved before T82 has no format: it loads as classic, whose column
 * ids its cards and pending counts already use. One saved before T83 has no health check: it loads as off.
 * One saved before T90 has no kind on its actions: each loads as an action.
 * One saved before T91 has no kind or age on its previous actions: each loads as a new action.
 * One saved before T93 has no dismissed nudge: it loads as not dismissed.
 * One saved before T66 has no timers for the phases it left: each starts from the plan when next entered.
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
  // A Worker from before T69 copies `hands` without emptying it when a topic ends, so after a rollback
  // a record can hold hands with no topic, which nobody could lower. The queue belongs to the topic.
  const settled = retro.topic === null && retro.hands.length > 0 ? { ...retro, hands: [] } : retro;
  const extras: Extras = {
    ...DEFAULT_EXTRAS,
    ...storedExtras(r.extras),
  };
  return {
    v: 1,
    createdAt: r.createdAt,
    retro: inFormat(settled),
    extras,
    claimants: Array.isArray(r.claimants) ? r.claimants.filter(isPlayerId) : [],
    resumed: storedResumed(r.resumed),
  };
}

/**
 * A Worker from before T82 keeps a stored format but takes cards in the classic columns, so after a rollback
 * a record can hold cards in columns its format lacks, which no page could draw. They go to the first column.
 */
function inFormat(retro: RetroState): RetroState {
  const [first] = retro.format.columns;
  const known = new Set(retro.format.columns.map((c) => c.id));
  const home = <T extends { readonly column: ColumnId }>(c: T): T => (first === undefined || known.has(c.column) ? c : { ...c, column: first.id });
  return { ...retro, drafts: retro.drafts.map(home), revealed: retro.revealed.map(home) };
}

function storedResumed(v: unknown): Readonly<Record<PlayerId, PlayerId>> {
  if (typeof v !== 'object' || v === null) return {};
  return Object.fromEntries(Object.entries(v).filter(([own, player]) => isPlayerId(own) && isPlayerId(player)));
}

/** The stored extras this build knows, each a boolean. A key from a newer build is ignored, so a rollback keeps the rest. */
function storedExtras(v: unknown): Partial<Extras> {
  if (typeof v !== 'object' || v === null) return {};
  const f = v as Record<string, unknown>;
  return Object.fromEntries(EXTRAS.filter((k) => typeof f[k] === 'boolean').map((k) => [k, f[k]]));
}

/** A record saved before T36: its players carry no initials. Before T88: its actions hold owner and due in the old shape. Before T90: they have no kind. */
type StoredRetro = Omit<RetroState, 'players' | 'actions' | 'previous'> & {
  /** Before T91: no kind and no waited. */
  readonly previous: readonly (Omit<PreviousAction, 'kind' | 'waited'> & Partial<Pick<PreviousAction, 'kind' | 'waited'>>)[];
  readonly players: readonly (Omit<Player, 'initials'> & { readonly initials?: Initials })[];
  readonly actions: readonly AnyAction[];
};

/** A player saved before T36 gets the initials its name would have prefilled at join; an action saved before T88 with no owner or due gets the defaults. */
function upgrade(retro: StoredRetro): RetroState {
  return {
    ...retro,
    players: retro.players.map((p) => ({ ...p, initials: p.initials ?? initialsFromName(p.name) })),
    previous: retro.previous.map((p) => ({ ...NEW_ITEM, ...p })),
    actions: retro.actions.map((a) => fromLegacy(a, { owner: { kind: 'team' }, due: { kind: 'next-retro' } })),
  };
}
