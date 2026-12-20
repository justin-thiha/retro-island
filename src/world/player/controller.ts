import type { Sea } from '../../retro/sea';
import { distanceToTrail, nearestTrailPoint, type Ground, type TrailPoint } from '../ground/ground';
import { SWIM_FLOOR } from '../ground/height';
import type { Vec3 } from '../vec3';
import type { Whirlpool } from '../whirlpool';

export type PlayerMode =
  | { readonly kind: 'grounded' }
  | { readonly kind: 'airborne'; readonly vy: number }
  /** Riding on another player's head: the controller is suspended and the position is set from outside each frame. */
  | { readonly kind: 'carried' }
  /** Thrown, knocked or hopping off a mount: ballistic, walking keys ignored, until the feet meet the ground. */
  | { readonly kind: 'flung'; readonly v: Vec3 }
  | { readonly kind: 'respawning'; readonly t: number; readonly to: TrailPoint }
  /** Spiralling down the whirlpool from radius r0 and angle a0 about its centre; done at DIVE_TIME. */
  | { readonly kind: 'diving'; readonly t: number; readonly centre: TrailPoint; readonly r0: number; readonly a0: number; readonly y0: number };

export interface PlayerState {
  readonly position: Vec3;
  readonly mode: PlayerMode;
}

export interface PlayerInput {
  readonly forward: number;
  readonly right: number;
  readonly run: boolean;
  readonly jump: boolean;
  readonly yaw: number;
}

export const WALK_SPEED = 11;
export const RUN_SPEED = 19;
export const JUMP_SPEED = 11;
export const GRAVITY = 30;
export const PLAYER_RADIUS = 0.5;

export const MAX_DT = 0.25;
export const SUBSTEP = 1 / 60;

export const SLOPE_EASY = 0.35;
export const SLOPE_BLOCK = 1;
export const SLOPE_MIN_FACTOR = 0.45;
export const TRAIL_FREE_RADIUS = 4;
const GRADE_PROBE = 0.5;
// A grounded player follows the ground down any drop smaller than this per substep;
// a bigger drop is a ledge, so the player falls instead of teleporting.
const SNAP_DROP = 0.6;

/** Swimming is this share of walking or running speed, and a swimmer cannot jump. */
export const SWIM_FACTOR = 0.65;
/** Past this distance from the island's centre the sea ends and the player is sent back. */
export const WORLD_EDGE = 330;
/** Feet this far under the ground mean the body slipped through it. */
const BELOW_FLOOR = 2;

/** The whirlpool draws a swimmer stroking toward its centre in at up to this speed, on top of their stroke. */
export const PULL_SPEED = 6;
/** A swimmer not heading in drifts back out at up to this speed. */
export const PUSH_SPEED = 4;
/** A body in the air over the whirlpool (thrown, knocked or jumping) is blown back out at this speed. */
export const AIR_PUSH = 10;
const SWIRL_SPEED = 3;
export const DIVE_TIME = 1.6;
const DIVE_TURNS = 2.5;
const DIVE_SINK = 3;
const DIVE_FADE = 0.5;

export const FADE_OUT = 0.4;
export const FADE_HOLD = 0.15;
export const FADE_IN = 0.4;
export const RESPAWN_TIME = FADE_OUT + FADE_HOLD + FADE_IN;

const GROUNDED: PlayerMode = { kind: 'grounded' };

export function spawnAt(ground: Ground, x: number, z: number): PlayerState {
  return { position: { x, y: ground.heightAt(x, z), z }, mode: GROUNDED };
}

/**
 * `sea` is the retro's rule for the water (src/retro/sea.ts): closed respawns waders, open
 * lets them swim. The whirlpool only turns in the open sea.
 */
export function step(state: PlayerState, input: PlayerInput, ground: Ground, dt: number, sea: Sea, whirlpool: Whirlpool | null): PlayerState {
  if (state.mode.kind === 'carried') return state;
  const total = Math.min(Math.max(dt, 0), MAX_DT);
  const n = Math.max(1, Math.ceil(total / SUBSTEP - 1e-9));
  const pool = sea === 'open' ? whirlpool : null;
  let s = state;
  for (let i = 0; i < n; i++) s = substep(s, input, ground, sea, pool, total / n);
  return s;
}

/** True once the spin-down has finished: the player has left through the whirlpool. */
export function hasDived(mode: PlayerMode): boolean {
  return mode.kind === 'diving' && mode.t >= DIVE_TIME;
}

/** True while the body floats in water too deep to stand in; only the open sea has swimmers. */
export function isSwimming(ground: Ground, sea: Sea, x: number, z: number): boolean {
  return sea === 'open' && ground.heightAt(x, z) < SWIM_FLOOR;
}

/** What the feet stand on: the ground, or the swimming level over deep open water. */
function floorAt(ground: Ground, sea: Sea, x: number, z: number): number {
  const h = ground.heightAt(x, z);
  return sea === 'open' ? Math.max(h, SWIM_FLOOR) : h;
}

function lost(ground: Ground, p: Vec3): boolean {
  return Math.hypot(p.x, p.z) > WORLD_EDGE || p.y < ground.heightAt(p.x, p.z) - BELOW_FLOOR;
}

export function fadeAlpha(mode: PlayerMode): number {
  if (mode.kind === 'diving') return Math.min(1, Math.max(0, (mode.t - (DIVE_TIME - DIVE_FADE)) / DIVE_FADE));
  if (mode.kind !== 'respawning') return 0;
  if (mode.t < FADE_OUT) return mode.t / FADE_OUT;
  if (mode.t < FADE_OUT + FADE_HOLD) return 1;
  return Math.max(0, 1 - (mode.t - FADE_OUT - FADE_HOLD) / FADE_IN);
}

/** Carried players follow their mount; nothing else moves them. */
export function carriedAt(position: Vec3): PlayerState {
  return { position, mode: { kind: 'carried' } };
}

/**
 * An impulse applied by this player's own client (D11). A respawning player
 * ignores it: the fade already owns the body.
 */
export function launch(state: PlayerState, v: Vec3): PlayerState {
  if (state.mode.kind === 'respawning') return state;
  return { position: state.position, mode: { kind: 'flung', v } };
}

/** Let go of a mount with no impulse: fall from where the feet are. */
export function dismount(state: PlayerState): PlayerState {
  return state.mode.kind === 'carried' ? { position: state.position, mode: { kind: 'airborne', vy: 0 } } : state;
}

function substep(s: PlayerState, input: PlayerInput, ground: Ground, sea: Sea, pool: Whirlpool | null, h: number): PlayerState {
  if (s.mode.kind === 'respawning') return advanceRespawn(s, s.mode, ground, h);
  if (s.mode.kind === 'diving') return advanceDive(s.mode, h);
  if (lost(ground, s.position)) return { ...s, mode: { kind: 'respawning', t: 0, to: nearestTrailPoint(ground, s.position.x, s.position.z) } };
  if (s.mode.kind === 'flung') return fly(s, s.mode.v, ground, sea, h);

  const stroke = walk(s.position, input, ground, sea, h);
  const swirled = pool ? swirl(pool, s.position, stroke, s.mode.kind === 'airborne', h) : { ...stroke, dive: false };
  const { x, z } = swirled;
  if (swirled.dive && pool) {
    const r0 = Math.hypot(x - pool.x, z - pool.z);
    const mode: PlayerMode = { kind: 'diving', t: 0, centre: { x: pool.x, z: pool.z }, r0, a0: Math.atan2(z - pool.z, x - pool.x), y0: s.position.y };
    return { position: { x, y: s.position.y, z }, mode };
  }
  const floor = floorAt(ground, sea, x, z);
  let y = s.position.y;
  let mode: PlayerMode = s.mode;

  if (mode.kind === 'grounded') {
    if (input.jump && !isSwimming(ground, sea, x, z)) mode = { kind: 'airborne', vy: JUMP_SPEED };
    else if (y - floor > SNAP_DROP) mode = { kind: 'airborne', vy: 0 };
    else y = floor;
  }
  if (mode.kind === 'airborne') {
    const vy = mode.vy - GRAVITY * h;
    y += vy * h;
    if (y <= floor) {
      y = floor;
      mode = GROUNDED;
    } else {
      mode = { kind: 'airborne', vy };
    }
  }
  if (sea === 'closed' && mode.kind === 'grounded' && ground.isWater(x, z)) {
    mode = { kind: 'respawning', t: 0, to: nearestTrailPoint(ground, x, z) };
  }
  return { position: { x, y, z }, mode };
}

/** A flung body lands on the floor the sea rule gives: the open sea catches it, the closed sea respawns it. */
function fly(s: PlayerState, v: Vec3, ground: Ground, sea: Sea, h: number): PlayerState {
  const vy = v.y - GRAVITY * h;
  const { x, z } = collide(ground, s.position.x + v.x * h, s.position.z + v.z * h);
  const floor = floorAt(ground, sea, x, z);
  const y = s.position.y + vy * h;
  if (y > floor) return { position: { x, y, z }, mode: { kind: 'flung', v: { x: v.x, y: vy, z: v.z } } };
  const position = { x, y: floor, z };
  if (sea === 'closed' && ground.isWater(x, z)) return { position, mode: { kind: 'respawning', t: 0, to: nearestTrailPoint(ground, x, z) } };
  return { position, mode: GROUNDED };
}

function advanceRespawn(
  s: PlayerState,
  mode: Extract<PlayerMode, { kind: 'respawning' }>,
  ground: Ground,
  h: number,
): PlayerState {
  const t = mode.t + h;
  const { to } = mode;
  const position =
    mode.t < FADE_OUT && t >= FADE_OUT ? { x: to.x, y: ground.heightAt(to.x, to.z), z: to.z } : s.position;
  return { position, mode: t >= RESPAWN_TIME ? GROUNDED : { kind: 'respawning', t, to } };
}

function advanceDive(mode: Extract<PlayerMode, { kind: 'diving' }>, h: number): PlayerState {
  const t = Math.min(DIVE_TIME, mode.t + h);
  const f = t / DIVE_TIME;
  const r = mode.r0 * (1 - f) ** 2;
  const a = mode.a0 + DIVE_TURNS * Math.PI * 2 * f * f;
  const position = { x: mode.centre.x + Math.cos(a) * r, y: mode.y0 - DIVE_SINK * f * f, z: mode.centre.z + Math.sin(a) * r };
  return { position, mode: { ...mode, t } };
}

interface Stroke {
  readonly x: number;
  readonly z: number;
  /** The unit direction the player is pressing toward, or null with no movement keys held. */
  readonly heading: { readonly x: number; readonly z: number } | null;
}

/**
 * The whirlpool's current on one substep. Only a swimmer stroking toward the centre is
 * drawn in, and only they dive on reaching the core; one adrift or swimming away is eased
 * back out, and one in the air is blown out, so a throw or a knock never ends anyone's session.
 */
export function swirl(w: Whirlpool, from: Vec3, stroke: Stroke, airborne: boolean, h: number): { x: number; z: number; dive: boolean } {
  const dx = from.x - w.x;
  const dz = from.z - w.z;
  const d = Math.hypot(dx, dz);
  if (d >= w.radius) return { x: stroke.x, z: stroke.z, dive: false };
  const [ux, uz] = d > 1e-6 ? [dx / d, dz / d] : [1, 0];
  const k = 1 - d / w.radius;
  const heading = stroke.heading;
  const inward = !airborne && heading !== null && heading.x * -ux + heading.z * -uz > 0;
  const radial = airborne ? AIR_PUSH : inward ? -PULL_SPEED * (0.3 + k) : PUSH_SPEED * (0.3 + k);
  const swirlSpeed = airborne ? 0 : SWIRL_SPEED * k;
  const x = stroke.x + (ux * radial - uz * swirlSpeed) * h;
  const z = stroke.z + (uz * radial + ux * swirlSpeed) * h;
  return { x, z, dive: inward && Math.hypot(x - w.x, z - w.z) < w.core };
}

function walk(p: Vec3, input: PlayerInput, ground: Ground, sea: Sea, h: number): Stroke {
  const len = Math.hypot(input.forward, input.right);
  if (len < 1e-6) return { ...collide(ground, p.x, p.z), heading: null };
  const scale = Math.max(1, len);
  const f = input.forward / scale;
  const r = input.right / scale;
  const sy = Math.sin(input.yaw);
  const cy = Math.cos(input.yaw);
  const dx = -sy * f + cy * r;
  const dz = -cy * f - sy * r;
  const mag = Math.hypot(dx, dz);
  const stroke = isSwimming(ground, sea, p.x, p.z) ? SWIM_FACTOR : 1;
  const speed = (input.run ? RUN_SPEED : WALK_SPEED) * stroke * slopeFactor(ground, sea, p.x, p.z, dx / mag, dz / mag);
  return { ...collide(ground, p.x + dx * speed * h, p.z + dz * speed * h), heading: { x: dx / mag, z: dz / mag } };
}

export function slopeFactor(ground: Ground, sea: Sea, x: number, z: number, ux: number, uz: number): number {
  const ahead = floorAt(ground, sea, x + ux * GRADE_PROBE, z + uz * GRADE_PROBE);
  const behind = floorAt(ground, sea, x - ux * GRADE_PROBE, z - uz * GRADE_PROBE);
  const grade = (ahead - behind) / (2 * GRADE_PROBE);
  if (grade <= SLOPE_EASY) return 1;
  if (grade >= SLOPE_BLOCK && distanceToTrail(ground, x, z) > TRAIL_FREE_RADIUS) return 0;
  const k = Math.min(1, (grade - SLOPE_EASY) / (SLOPE_BLOCK - SLOPE_EASY));
  return 1 - (1 - SLOPE_MIN_FACTOR) * k;
}

function collide(ground: Ground, x: number, z: number): { x: number; z: number } {
  let px = x;
  let pz = z;
  for (const c of ground.colliders) {
    const dx = px - c.x;
    const dz = pz - c.z;
    const d = Math.hypot(dx, dz);
    const min = c.r + PLAYER_RADIUS;
    if (d < min && d > 1e-4) {
      px = c.x + (dx / d) * min;
      pz = c.z + (dz / d) * min;
    }
  }
  return { x: px, z: pz };
}
