import { heightAt, isWater } from '../world/ground/height';
import type { Vec3 } from '../world/vec3';

export interface Terrain {
  heightAt(x: number, z: number): number;
  isWater(x: number, z: number): boolean;
}

export const island: Terrain = { heightAt, isWater };

export interface Throw {
  readonly from: Vec3;
  readonly v: Vec3;
}

export interface Landing {
  readonly at: Vec3;
  readonly ms: number;
  readonly wet: boolean;
}

export const GRAVITY = -18;
export const FLIGHT_CAP_MS = 4000;
export const THROW_SPEED_MAX = 22;
export const THROW_REACH = 3;

const STEP_MS = 10;

export function arcPoint(t: Throw, ms: number): Vec3 {
  const s = ms / 1000;
  return {
    x: t.from.x + t.v.x * s,
    y: t.from.y + t.v.y * s + 0.5 * GRAVITY * s * s,
    z: t.from.z + t.v.z * s,
  };
}

export function speed(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z);
}

export function land(t: Throw, ground: Terrain): Landing {
  const floor = (x: number, z: number) => Math.max(ground.heightAt(x, z), 0);
  const below = (ms: number) => {
    const p = arcPoint(t, ms);
    return p.y <= floor(p.x, p.z);
  };
  for (let ms = STEP_MS; ms <= FLIGHT_CAP_MS; ms += STEP_MS) {
    if (!below(ms)) continue;
    let lo = ms - STEP_MS, hi = ms;
    for (let i = 0; i < 8; i++) {
      const mid = (lo + hi) / 2;
      if (below(mid)) hi = mid;
      else lo = mid;
    }
    return settle(t, ground, hi, false);
  }
  return settle(t, ground, FLIGHT_CAP_MS, true);
}

function settle(t: Throw, ground: Terrain, ms: number, capped: boolean): Landing {
  const p = arcPoint(t, ms);
  const at = { x: p.x, y: Math.max(ground.heightAt(p.x, p.z), 0), z: p.z };
  return { at, ms, wet: capped || ground.isWater(at.x, at.z) };
}
