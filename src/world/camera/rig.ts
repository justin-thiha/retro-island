import { COLLIDER_HEIGHT, type Ground } from '../ground/ground';
import type { Vec3 } from '../vec3';

export interface Orbit {
  readonly yaw: number;
  readonly pitch: number;
  readonly distance: number;
}

export interface Rig {
  readonly orbit: Orbit;
  readonly target: Vec3;
  readonly reach: number;
}

// The orbit opens over the shoulder: close enough that the house-head reads in the
// lower middle of the frame, high enough that the trail ahead stays in view.
export const MIN_DISTANCE = 3;
export const MAX_DISTANCE = 22;
export const DEFAULT_DISTANCE = 7;
export const DEFAULT_PITCH = 0.3;
// Scroll zoom is proportional, so one notch feels the same near the head and far out.
const ZOOM_RATE = 0.0012;
export const MIN_PITCH = 0.06;
export const MAX_PITCH = 1.25;
export const HEAD_HEIGHT = 2.6;

// Vertical clearance kept above the terrain, and radial clearance kept outside a
// collider. The collider margin stays below the player radius so a player hugging a
// boulder never puts the look target itself inside the margin.
export const TERRAIN_MARGIN = 0.6;
export const COLLIDER_MARGIN = 0.3;
const CLIP_STEP = 0.2;

const FOLLOW_RATE = 12;
const EASE_OUT_RATE = 3;

export function clampOrbit(o: Orbit): Orbit {
  return {
    yaw: o.yaw,
    pitch: Math.min(MAX_PITCH, Math.max(MIN_PITCH, o.pitch)),
    distance: Math.min(MAX_DISTANCE, Math.max(MIN_DISTANCE, o.distance)),
  };
}

export function dragOrbit(o: Orbit, dx: number, dy: number): Orbit {
  return clampOrbit({ ...o, yaw: o.yaw - dx * 0.006, pitch: o.pitch + dy * 0.005 });
}

export function zoomOrbit(o: Orbit, deltaY: number): Orbit {
  return scaleOrbit(o, Math.exp(deltaY * ZOOM_RATE));
}

export function scaleOrbit(o: Orbit, ratio: number): Orbit {
  return clampOrbit({ ...o, distance: o.distance * ratio });
}

export function orbitDirection(o: Orbit): Vec3 {
  const cp = Math.cos(o.pitch);
  return { x: Math.sin(o.yaw) * cp, y: Math.sin(o.pitch), z: Math.cos(o.yaw) * cp };
}

export function isBlocked(ground: Ground, p: Vec3): boolean {
  if (p.y < ground.heightAt(p.x, p.z) + TERRAIN_MARGIN) return true;
  return ground.colliders.some(
    (c) =>
      Math.hypot(p.x - c.x, p.z - c.z) < c.r + COLLIDER_MARGIN &&
      p.y < ground.heightAt(c.x, c.z) + COLLIDER_HEIGHT + TERRAIN_MARGIN,
  );
}

/** `p`, raised straight up until nothing blocks it: where a camera crossing the island in a line can be. */
export function liftClear(ground: Ground, p: Vec3): Vec3 {
  let y = Math.max(p.y, ground.heightAt(p.x, p.z) + TERRAIN_MARGIN);
  for (const c of ground.colliders) {
    if (Math.hypot(p.x - c.x, p.z - c.z) < c.r + COLLIDER_MARGIN) y = Math.max(y, ground.heightAt(c.x, c.z) + COLLIDER_HEIGHT + TERRAIN_MARGIN);
  }
  return { x: p.x, y, z: p.z };
}

export function along(from: Vec3, dir: Vec3, t: number): Vec3 {
  return { x: from.x + dir.x * t, y: from.y + dir.y * t, z: from.z + dir.z * t };
}

// The farthest distance along the ray from `from` whose whole segment is clear.
export function clearReach(ground: Ground, from: Vec3, dir: Vec3, max: number): number {
  let clear = 0;
  for (let t = CLIP_STEP; clear < max; t += CLIP_STEP) {
    const next = Math.min(t, max);
    if (isBlocked(ground, along(from, dir, next))) return clear;
    clear = next;
  }
  return clear;
}

export function headOf(feet: Vec3): Vec3 {
  return { x: feet.x, y: feet.y + HEAD_HEIGHT, z: feet.z };
}

export function startRig(orbit: Orbit, feet: Vec3, ground: Ground): Rig {
  const o = clampOrbit(orbit);
  const target = headOf(feet);
  return { orbit: o, target, reach: clearReach(ground, target, orbitDirection(o), o.distance) };
}

// Follow damping on the target. Pulling in towards the target is immediate so the
// camera never sits inside anything; easing back out is damped so it does not pop.
export function stepRig(rig: Rig, feet: Vec3, ground: Ground, dt: number): { rig: Rig; camera: Vec3 } {
  const head = headOf(feet);
  const k = 1 - Math.exp(-FOLLOW_RATE * dt);
  const target = {
    x: rig.target.x + (head.x - rig.target.x) * k,
    y: rig.target.y + (head.y - rig.target.y) * k,
    z: rig.target.z + (head.z - rig.target.z) * k,
  };
  const dir = orbitDirection(rig.orbit);
  const free = clearReach(ground, target, dir, rig.orbit.distance);
  const reach = free <= rig.reach ? free : rig.reach + (free - rig.reach) * (1 - Math.exp(-EASE_OUT_RATE * dt));
  return { rig: { ...rig, target, reach }, camera: along(target, dir, reach) };
}
