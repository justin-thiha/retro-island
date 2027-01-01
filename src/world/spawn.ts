import type { Point, Pose } from '../net/protocol';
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
  return { ...gatherSpot(stop, random), yaw: DEFAULT_SPAWN.yaw };
}

/** Where a gathered body stands: spread around the stop, the campfire included. */
export function gatherSpot(stop: Point, random: () => number = Math.random): Point {
  const r = ARRIVAL_SPREAD * Math.sqrt(random());
  const a = random() * Math.PI * 2;
  return { x: stop.x + r * Math.cos(a), z: stop.z + r * Math.sin(a) };
}

/** `last` is where this player already stood in the room, when the island comes back after Board only. */
export function initialSpawn(search: string, stop: Point, last: Pose | null = null): Spawn {
  // A body's ry is its yaw half a turn round.
  if (last) return { x: last.x, z: last.z, yaw: Math.atan2(-Math.sin(last.ry), -Math.cos(last.ry)) };
  const arrival = arrivalAt(stop);
  if (!import.meta.env.DEV) return arrival;
  const at = new URLSearchParams(search).get('at');
  if (!at || !isStopId(at)) return arrival;
  return { ...DEFAULT_SPAWN, x: STOPS[at].x, z: STOPS[at].z };
}
