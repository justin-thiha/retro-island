import type { Point } from '../net/protocol';
import { isStopId, STOPS } from './ground/stops';

export interface Spawn {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}

const DEFAULT_SPAWN: Spawn = { x: STOPS.fire.x + 7, z: STOPS.fire.z + 8, yaw: -Math.PI / 4 };
/** Bodies arriving at a stop land within this distance of its centre, so they do not stack. */
export const ARRIVAL_SPREAD = 4;

/**
 * Where a body arriving at `stop` (the server's current stop, from welcome or
 * gather) stands. The campfire has a fixed arrival point beside the fire;
 * every other stop spreads arrivals around its centre.
 */
export function arrivalAt(stop: Point, random: () => number = Math.random): Spawn {
  if (stop.x === STOPS.fire.x && stop.z === STOPS.fire.z) return DEFAULT_SPAWN;
  const r = ARRIVAL_SPREAD * Math.sqrt(random());
  const a = random() * Math.PI * 2;
  return { x: stop.x + r * Math.cos(a), z: stop.z + r * Math.sin(a), yaw: DEFAULT_SPAWN.yaw };
}

export function initialSpawn(search: string, stop: Point): Spawn {
  const arrival = arrivalAt(stop);
  if (!import.meta.env.DEV) return arrival;
  const at = new URLSearchParams(search).get('at');
  if (!at || !isStopId(at)) return arrival;
  return { ...DEFAULT_SPAWN, x: STOPS[at].x, z: STOPS[at].z };
}
