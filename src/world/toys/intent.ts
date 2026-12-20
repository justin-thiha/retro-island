import type { PlayerView } from '../../retro/project';
import type { CardId } from '../../retro/types';
import { THROW_SPEED_MAX } from '../../toys/arc';
import { KINDS, spotAt, type ToyRef } from '../../toys/model';
import type { ToyState } from '../../net/toys';
import type { Aim } from '../aim';
import type { StationId } from '../stations/station';
import type { Vec3 } from '../vec3';

export type GrabIntent =
  | { readonly kind: 'grab'; readonly toy: ToyRef }
  | { readonly kind: 'place'; readonly card: CardId }
  | { readonly kind: 'drop' };

/** A full hand places a card at the crystal and drops anything anywhere else; an empty one grabs the aimed card. */
export function grabIntent(
  view: Pick<PlayerView, 'cards' | 'crystal'>,
  mine: ToyRef | null,
  aim: Aim | null,
  station: StationId | null,
): GrabIntent | null {
  if (mine) return mine.kind === 'card' && station === 'crystal' ? { kind: 'place', card: mine.id } : { kind: 'drop' };
  if (aim?.kind !== 'card' || aim.id === view.crystal) return null;
  const card = view.cards.find((c) => c.id === aim.id);
  return card ? { kind: 'grab', toy: { kind: 'card', id: card.id } } : null;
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

export function nextChange(state: ToyState, now: number): number | null {
  let next: number | null = null;
  for (const c of state.carried) {
    if (c.at !== 'thrown') continue;
    const end = c.landing.wet ? c.thrownAt + c.landing.ms : c.thrownAt + c.landing.ms + KINDS[c.toy.kind].lingerMs;
    for (const t of [c.thrownAt + c.landing.ms, end]) if (t > now && (next === null || t < next)) next = t;
  }
  return next;
}
