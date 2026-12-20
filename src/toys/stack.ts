import type { PlayerId } from '../retro/types';
import type { Vec3 } from '../world/vec3';

/**
 * Who rides on whose head: rider to mount. A player is a mount for at most one
 * rider, so every stack is a chain from its base (carried by nobody) to its top
 * (carrying nobody).
 */
export type Riders = ReadonlyMap<PlayerId, PlayerId>;

/** Feet of a rider above the feet of its mount: the roof ridge of a house-head. */
export const RIDE_HEIGHT = 1.25;
/** Players in one stack, the base included. */
export const MAX_STACK = 6;

/** Player throw speeds are larger than a card's: a body is heavier but the controller's gravity is stronger. */
export const PLAYER_THROW_SPEED = 17;
export const PLAYER_THROW_SPEED_MAX = 24;
export const PLAYER_THROW_LIFT = 0.55;
/** A put-down rider is tossed this far ahead and up, along its base's facing. */
export const SET_DOWN = { forward: 3, up: 4 } as const;
/** A wriggler hops backwards off its mount. */
export const WRIGGLE_HOP = { back: 2.5, up: 6 } as const;

/** After any release a player cannot be grabbed again for this long (server clock). */
export const REGRAB_GRACE_MS = 3000;
/** A thrown player's flight is a second or two; the grace covers it and three more seconds on the ground. */
export const THROWN_GRACE_MS = 5500;

/** Wriggling free: this many Space presses within the window. */
export const WRIGGLE_PRESSES = 5;
export const WRIGGLE_WINDOW_MS = 2000;

export function mountOf(riders: Riders, p: PlayerId): PlayerId | null {
  return riders.get(p) ?? null;
}

export function riderOf(riders: Riders, mount: PlayerId): PlayerId | null {
  for (const [r, m] of riders) if (m === mount) return r;
  return null;
}

/** The bottom of p's stack; p itself when nobody carries it. */
export function baseOf(riders: Riders, p: PlayerId): PlayerId {
  let at = p;
  for (let i = 0; i < MAX_STACK * 4; i++) {
    const m = riders.get(at);
    if (m === undefined) return at;
    at = m;
  }
  return at;
}

/** 0 for a base, 1 for the player on its head, and so on. */
export function depthOf(riders: Riders, p: PlayerId): number {
  let d = 0;
  for (let at = riders.get(p); at !== undefined && d < MAX_STACK * 4; at = riders.get(at)) d++;
  return d;
}

/** p's stack from p upward, p first. */
export function above(riders: Riders, p: PlayerId): PlayerId[] {
  const out = [p];
  for (let r = riderOf(riders, p); r !== null && out.length < MAX_STACK * 4; r = riderOf(riders, r)) out.push(r);
  return out;
}

/** The highest player in p's whole stack. */
export function topOf(riders: Riders, p: PlayerId): PlayerId {
  const chain = above(riders, baseOf(riders, p));
  return chain[chain.length - 1]!;
}

export function stackSize(riders: Riders, p: PlayerId): number {
  return above(riders, baseOf(riders, p)).length;
}

/** Where a rider's feet sit: straight above its base, one roof per level. */
export function ridePoint(base: Vec3, depth: number): Vec3 {
  return { x: base.x, y: base.y + depth * RIDE_HEIGHT, z: base.z };
}

/** A throw along the thrower's look, lifted, at the player throw speed. */
export function playerThrowVelocity(forward: Vec3): Vec3 {
  const x = forward.x, y = forward.y + PLAYER_THROW_LIFT, z = forward.z;
  const scale = PLAYER_THROW_SPEED / (Math.hypot(x, y, z) || 1);
  return { x: x * scale, y: y * scale, z: z * scale };
}

/** Facing (sin ry, cos ry), as the wire's ry turns a body. */
export function setDownVelocity(ry: number): Vec3 {
  return { x: Math.sin(ry) * SET_DOWN.forward, y: SET_DOWN.up, z: Math.cos(ry) * SET_DOWN.forward };
}

export function wriggleVelocity(ry: number): Vec3 {
  return { x: -Math.sin(ry) * WRIGGLE_HOP.back, y: WRIGGLE_HOP.up, z: -Math.cos(ry) * WRIGGLE_HOP.back };
}

/** Presses still inside the window after one more at `now`, and whether they break free. */
export function wriggle(presses: readonly number[], now: number): { readonly presses: number[]; readonly free: boolean } {
  const kept = [...presses.filter((t) => now - t < WRIGGLE_WINDOW_MS), now];
  return kept.length >= WRIGGLE_PRESSES ? { presses: [], free: true } : { presses: kept, free: false };
}

/** A falling player whose feet come down through the roof of a stack's top, within this of its centre, climbs on. */
export const CLIMB_RADIUS = 0.75;
/** Feet already this far below the roof when the frame starts do not count: they went past it. */
export const CLIMB_BAND = 0.45;

export interface Head {
  readonly top: PlayerId;
  /** Where a new rider's feet would sit. */
  readonly at: Vec3;
}

/**
 * The roof the feet came down on between two frames, if any: the closest whose height the
 * feet crossed going down (or are within the band of), within the radius. Checking the
 * crossing rather than the band keeps it independent of the frame rate.
 */
export function climbTarget(before: Vec3, feet: Vec3, heads: readonly Head[]): PlayerId | null {
  if (feet.y >= before.y) return null;
  let best: { top: PlayerId; d: number } | null = null;
  for (const h of heads) {
    const d = Math.hypot(feet.x - h.at.x, feet.z - h.at.z);
    const crossed = before.y >= h.at.y - CLIMB_BAND && feet.y <= h.at.y + CLIMB_BAND;
    if (d > CLIMB_RADIUS || !crossed) continue;
    if (!best || d < best.d) best = { top: h.top, d };
  }
  return best?.top ?? null;
}
