import spec from '../../art/house-head/spec.json';
import type { CardId, PlayerId } from '../retro/types';
import type { Vec3 } from '../world/vec3';
import { arcPoint, type Landing, type Terrain, type Throw } from './arc';
import type { Extra } from './extras';

/** One paper plane per seat in the room (LIMITS.players). An id names a plane, never a player. */
export const PLANE_IDS = ['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10', 'p11', 'p12', 'p13', 'p14', 'p15'] as const;
export type PlaneId = (typeof PLANE_IDS)[number];

/** A revealed card's cube (T39), the room's one beach ball, or a paper plane (T70). */
export type ToyRef =
  | { readonly kind: 'card'; readonly id: CardId }
  | { readonly kind: 'ball'; readonly id: 'ball' }
  | { readonly kind: 'plane'; readonly id: PlaneId };
export type ToyKind = ToyRef['kind'];

export type ToyKey = string & { readonly __toyKey: true };
export const toyKey = (ref: ToyRef): ToyKey => `${ref.kind}:${ref.id}` as ToyKey;

export interface KindRules {
  /** The extra that switches the kind (D18). */
  readonly extra: Extra;
  /** How long it lies where it landed before it goes home. Infinity lies until it is grabbed again or the retro moves to another stop. */
  readonly lingerMs: number;
}

export const KINDS: Readonly<Record<ToyKind, KindRules>> = {
  card: { extra: 'grab', lingerMs: 4000 },
  ball: { extra: 'throwables', lingerMs: Infinity },
  plane: { extra: 'throwables', lingerMs: 4000 },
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

/** The first plane still in the crate: neither held, flying nor lying. Null when every plane is out. */
export function nextPlane(carried: readonly Carry[], now: number): PlaneId | null {
  const out = new Set<string>();
  for (const c of carried) if (c.toy.kind === 'plane' && spotAt(c, now).at !== 'gone') out.add(c.toy.id);
  return PLANE_IDS.find((id) => !out.has(id)) ?? null;
}

type Triple = readonly [number, number, number];

/** How a body carries each kind, from art/house-head/spec.json `hold`, where the fields are explained. */
export interface Hold {
  readonly hands: 1 | 2;
  /** Of the item's full size. */
  readonly scale: number;
  readonly aim: Triple;
  readonly at: Triple;
  readonly turn: Triple;
  readonly lean: number;
}
export const HOLD = spec.hold as unknown as Readonly<Record<ToyKind, Hold>>;

export type BodyPose = { readonly x: number; readonly y: number; readonly z: number; readonly ry: number };

/** A point in a body's own frame (x < 0 its right, +z ahead) in the world. */
export function fromBody(pose: BodyPose, at: Vec3): Vec3 {
  const sin = Math.sin(pose.ry), cos = Math.cos(pose.ry);
  return { x: pose.x + at.x * cos + at.z * sin, y: pose.y + at.y, z: pose.z - at.x * sin + at.z * cos };
}

/** The centre of what a standing body holds. The draw adds the body's bob to it. */
export function handPoint(pose: BodyPose, kind: ToyKind): Vec3 {
  const { at: [x, y, z], lean } = HOLD[kind];
  const sin = Math.sin(lean), cos = Math.cos(lean);
  return fromBody(pose, { x, y: y * cos + z * sin, z: z * cos - y * sin });
}

/** The hands are so low that a throw up a slope would start in it, so the flick clears the ground or the sea ahead by this. */
const RELEASE_CLEARANCE = 0.5;

/** Where a throw leaves the hand. */
export function throwStart(pose: BodyPose, kind: ToyKind, ground: Pick<Terrain, 'heightAt'>): Vec3 {
  const hand = handPoint(pose, kind);
  return { ...hand, y: Math.max(hand.y, Math.max(ground.heightAt(hand.x, hand.z), 0) + RELEASE_CLEARANCE) };
}
