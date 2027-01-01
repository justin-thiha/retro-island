import type { PlayerView } from '../../retro/project';
import type { GrabHint } from '../../app/clientStore';
import type { CardId, PlayerId } from '../../retro/types';
import { THROW_SPEED_MAX } from '../../toys/arc';
import { blocksGrab, KINDS, nextPlane as firstPlane, PLANE_IDS, type PlaneId, spotAt, type ToyRef, toyKey } from '../../toys/model';
import { MAX_STACK, type Riders, riderOf, stackSize, topOf } from '../../toys/stack';
import type { RoomError } from '../../net/retroRoom';
import { heldBy, type ToyState } from '../../net/toys';
import type { Aim } from '../aimTarget';
import type { StationId } from '../stations/station';
import type { Vec3 } from '../vec3';
import type { AimedPlayer } from './bodies';

export type GrabIntent =
  | { readonly kind: 'grab'; readonly toy: ToyRef }
  | { readonly kind: 'place'; readonly card: CardId }
  | { readonly kind: 'drop' };

/** What the crate and every plane still in it are aimed at as. A plane lying on the ground goes by its own id. */
export const CRATE = 'crate';

/** Aim kinds that are toys. */
export const isToyAim = (aim: Aim | null): boolean => aim?.kind === 'card' || aim?.kind === 'ball' || aim?.kind === 'plane';

/**
 * A full hand places a card at the crystal, which takes none once the retro is done, and drops anything anywhere else; an empty one grabs what
 * is aimed at. The crate hands out `nextPlane`, whichever of its planes is aimed at.
 */
export function grabIntent(
  view: Pick<PlayerView, 'cards' | 'crystal' | 'phase'>,
  mine: ToyRef | null,
  aim: Aim | null,
  station: StationId | null,
  nextPlane: PlaneId | null,
): GrabIntent | null {
  if (mine) return mine.kind === 'card' && station === 'crystal' && view.phase !== 'done' ? { kind: 'place', card: mine.id } : { kind: 'drop' };
  if (aim?.kind === 'ball') return { kind: 'grab', toy: { kind: 'ball', id: 'ball' } };
  if (aim?.kind === 'plane') {
    const id = aim.id === CRATE ? nextPlane : (aim.id as PlaneId);
    return id && { kind: 'grab', toy: { kind: 'plane', id } };
  }
  if (aim?.kind !== 'card' || aim.id === view.crystal) return null;
  const card = view.cards.find((c) => c.id === aim.id);
  return card ? { kind: 'grab', toy: { kind: 'card', id: card.id } } : null;
}

/** What G does right now. GrabKeys sends it and the hint words it, so the two never disagree (T120). */
export type GAction =
  | GrabIntent
  | { readonly kind: 'grabPlayer'; readonly id: PlayerId }
  | { readonly kind: 'setDownPlayer'; readonly id: PlayerId };

export interface GScene {
  readonly view: Pick<PlayerView, 'cards' | 'crystal' | 'phase'>;
  readonly toys: ToyState;
  readonly you: PlayerId | null;
  readonly aim: Aim | null;
  /** The body in sight within reach. */
  readonly body: AimedPlayer | null;
  readonly station: StationId | null;
  readonly now: number;
}

/** The top of the stack on your head, which G and the click act on (T41). Null for a rider, whose own mount decides. */
export function carriedTop(riders: Riders, you: PlayerId | null): PlayerId | null {
  return you && riderOf(riders, you) !== null && !riders.has(you) ? topOf(riders, you) : null;
}

/** Null where G does nothing, including every grab this client already knows the room would refuse. */
export function gAction({ view, toys, you, aim, body, station, now }: GScene): GAction | null {
  const { extras, carried, riders } = toys;
  if (!extras || !you) return null;
  const top = carriedTop(riders, you);
  if (top) return { kind: 'setDownPlayer', id: top };
  const mine = heldBy(toys, you);
  // In the middle of a stack: whoever rides you fills your hands.
  if (!mine && riderOf(riders, you) !== null) return null;
  const liftable = !mine && extras.throwPlayers && !riders.has(you) && body !== null && stackSize(riders, body.id) < MAX_STACK;
  if (liftable && (!aim || !isToyAim(aim) || body.distance < aim.distance)) return { kind: 'grabPlayer', id: body.id };
  const intent = grabIntent(view, mine, aim, station, firstPlane(carried, now));
  if (intent?.kind !== 'grab') return intent;
  const key = toyKey(intent.toy);
  const taken = carried.some((c) => toyKey(c.toy) === key && blocksGrab(c, now));
  return extras[KINDS[intent.toy.kind].extra] && !taken ? intent : null;
}

/** The hint for what G does. None for a stack on your head, which has its own lines (CARRY_CONTROLS). */
export function grabHint(action: GAction | null, nameOf: (id: PlayerId) => string | undefined): GrabHint | null {
  switch (action?.kind) {
    case 'grab':
      return { at: 'aim', kind: action.toy.kind };
    case 'grabPlayer': {
      const name = nameOf(action.id);
      return name === undefined ? null : { at: 'aim', kind: 'player', name };
    }
    case 'place':
    case 'drop':
      return { at: 'held', crystal: action.kind === 'place' };
    default:
      return null;
  }
}

/** Takes a plane from the crate. When someone else was faster to `first`, it tries the ones after it. */
export async function grabFromCrate(first: PlaneId, grab: (toy: ToyRef) => Promise<RoomError | null>): Promise<void> {
  for (const id of PLANE_IDS.slice(PLANE_IDS.indexOf(first))) {
    if ((await grab({ kind: 'plane', id }))?.code !== 'toy-unavailable') return;
  }
}

export const THROW_SPEED = 13;
export const LIFT = 0.35;

export function throwVelocity(forward: Vec3): Vec3 {
  const x = forward.x, y = forward.y + LIFT, z = forward.z;
  const scale = Math.min(THROW_SPEED, THROW_SPEED_MAX) / (Math.hypot(x, y, z) || 1);
  return { x: x * scale, y: y * scale, z: z * scale };
}

export function carriedCards(state: ToyState, now: number): ReadonlySet<CardId> {
  const out = new Set<CardId>();
  for (const c of state.carried) if (c.toy.kind === 'card' && spotAt(c, now).at !== 'gone') out.add(c.toy.id);
  return out;
}

/** When the set of cards away from their places next changes. */
export function nextChange(state: ToyState, now: number): number | null {
  let next: number | null = null;
  for (const c of state.carried) {
    if (c.at !== 'thrown' || c.toy.kind !== 'card') continue;
    const end = c.landing.wet ? c.thrownAt + c.landing.ms : c.thrownAt + c.landing.ms + KINDS[c.toy.kind].lingerMs;
    for (const t of [c.thrownAt + c.landing.ms, end]) if (t > now && (next === null || t < next)) next = t;
  }
  return next;
}
