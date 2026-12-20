import look from '../../../art/island/look.json';
import { STOP_ORDER, STOPS } from './stops';

// The sea plane sits at y = 0. Ground counts as water only half a unit below it, so the
// player can wade along the waterline, and the terrain mesh (which is coarser than
// heightAt) never shows sand where the player is already respawning.
export const WATER_DEPTH = -0.5;

/** Feet height of a swimmer in the open sea: the body floats chest deep, head clear of the water. */
export const SWIM_FLOOR = -1.2;

/** The open sea's floor, where every island's slope bottoms out. */
export const SEA_FLOOR = look.horizonIslands.seaFloor;

export interface HorizonIsland {
  readonly name: string;
  readonly x: number;
  readonly z: number;
  readonly r: number;
  readonly peak: number;
  readonly trees: number;
}

export const HORIZON_ISLANDS: readonly HorizonIsland[] = look.horizonIslands.islands;

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function rawHeight(x: number, z: number): number {
  const island = 1 - smoothstep(72, 104, Math.hypot(x, z));
  const noise =
    Math.sin(x * 0.09 + 1.3) * Math.cos(z * 0.08) * 1.6 + Math.sin(x * 0.21 + z * 0.17) * 0.7;
  const mountain = 38 * Math.exp(-((x - 46) ** 2 + (z + 46) ** 2) / 1568);
  const hill = 9 * Math.exp(-((x + 50) ** 2 + (z + 30) ** 2) / 500);
  return island * (3.4 + noise + mountain + hill) + SEA_FLOOR;
}

export const STOP_LIST = STOP_ORDER.map((id) => {
  const s = STOPS[id];
  return { ...s, h: rawHeight(s.x, s.z) };
});

export function nearestHorizonIsland(x: number, z: number): HorizonIsland {
  return HORIZON_ISLANDS.reduce((best, h) => (Math.hypot(h.x - x, h.z - z) < Math.hypot(best.x - x, best.z - z) ? h : best));
}

/** A rounded cone with a little lumpiness, so no two islands share a silhouette. */
function horizonHeight(x: number, z: number): number {
  let h = SEA_FLOOR;
  for (let i = 0; i < HORIZON_ISLANDS.length; i++) {
    const s = HORIZON_ISLANDS[i]!;
    const dx = x - s.x;
    const dz = z - s.z;
    if (dx * dx + dz * dz >= s.r * s.r) continue;
    const d = Math.sqrt(dx * dx + dz * dz);
    const k = 1 - smoothstep(0, s.r, d);
    const lumps = Math.sin(x * 0.23 + i * 1.7) * Math.cos(z * 0.19 - i) * 0.8;
    h = Math.max(h, SEA_FLOOR + (s.peak - SEA_FLOOR) * k + lumps * k * (1 - k) * 4);
  }
  return h;
}

export function heightAt(x: number, z: number): number {
  let h = rawHeight(x, z);
  for (const s of STOP_LIST) {
    const w = 1 - smoothstep(s.r * 0.65, s.r * 1.5, Math.hypot(x - s.x, z - s.z));
    if (w > 0) h += (s.h - h) * w;
  }
  return Math.max(h, horizonHeight(x, z));
}

export function isWater(x: number, z: number): boolean {
  return heightAt(x, z) < WATER_DEPTH;
}
