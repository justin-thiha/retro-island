import type { CardId, PlayerId } from '../retro/types';
import type { Vec3 } from '../world/vec3';
import { arcPoint, type Landing, type Throw } from './arc';

/** A revealed card's cube (T39). */
export type ToyRef = { readonly kind: 'card'; readonly id: CardId };
export type ToyKind = ToyRef['kind'];

export type ToyKey = string & { readonly __toyKey: true };
export const toyKey = (ref: ToyRef): ToyKey => `${ref.kind}:${ref.id}` as ToyKey;

export interface KindRules {
  readonly lingerMs: number;
}

export const KINDS: Readonly<Record<ToyKind, KindRules>> = {
  card: { lingerMs: 4000 },
};

export type Carry =
  | { readonly at: 'held'; readonly toy: ToyRef; readonly holder: PlayerId }
  | {
      readonly at: 'thrown';
      readonly toy: ToyRef;
      readonly throw: Throw;
      readonly landing: Landing;
      readonly thrownAt: number;
    };

export type Spot =
  | { readonly at: 'hand'; readonly holder: PlayerId }
  | { readonly at: 'air'; readonly point: Vec3 }
  | { readonly at: 'ground'; readonly point: Vec3 }
  | { readonly at: 'gone' };

export function spotAt(carry: Carry, now: number): Spot {
  if (carry.at === 'held') return { at: 'hand', holder: carry.holder };
  const t = now - carry.thrownAt;
  const { landing } = carry;
  if (t < landing.ms) return { at: 'air', point: arcPoint(carry.throw, Math.max(0, t)) };
  if (landing.wet || t >= landing.ms + KINDS[carry.toy.kind].lingerMs) return { at: 'gone' };
  return { at: 'ground', point: landing.at };
}

export function blocksGrab(carry: Carry, now: number): boolean {
  const at = spotAt(carry, now).at;
  return at === 'hand' || at === 'air';
}

export const HAND_OFFSET = { forward: 0.7, up: 1.1 } as const;

export function handPoint(pose: { readonly x: number; readonly y: number; readonly z: number; readonly ry: number }): Vec3 {
  return {
    x: pose.x + Math.sin(pose.ry) * HAND_OFFSET.forward,
    y: pose.y + HAND_OFFSET.up,
    z: pose.z + Math.cos(pose.ry) * HAND_OFFSET.forward,
  };
}
