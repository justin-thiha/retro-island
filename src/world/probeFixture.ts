import type { Ground } from './ground/ground';
import { EYE_HEIGHT } from './camera/firstPerson';
import type { Spawn } from './spawn';
import type { Vec3 } from './vec3';

export interface Probe {
  readonly id: string;
  readonly position: Vec3;
  readonly yaw: number;
}

export const PROBE_SIZE = { width: 0.6, height: 1.6, depth: 0.6 } as const;

// Dev builds accept ?probes=3,6 so verification can place aim targets at known
// distances straight ahead of the spawn, at the spawn's eye height.
export function probeDistances(search: string, dev: boolean): number[] {
  if (!dev) return [];
  const raw = new URLSearchParams(search).get('probes');
  if (!raw) return [];
  return raw
    .split(',')
    .map(Number)
    .filter((d) => Number.isFinite(d) && d > 0);
}

export function placeProbes(spawn: Spawn, ground: Ground, distances: readonly number[]): Probe[] {
  const y = ground.heightAt(spawn.x, spawn.z) + EYE_HEIGHT;
  const fx = -Math.sin(spawn.yaw);
  const fz = -Math.cos(spawn.yaw);
  return distances.map((d) => ({
    id: `probe-${d}`,
    position: { x: spawn.x + fx * d, y, z: spawn.z + fz * d },
    yaw: spawn.yaw,
  }));
}
