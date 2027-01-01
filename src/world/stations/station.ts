// The pure half of the station registry: no React, no three.js, so it unit-tests in node and the
// prompts and the board read it without loading the 3D world.

import { PHASE_INFO } from '../../board/phases';
import type { PlayerView } from '../../retro/project';
import { OPEN_PHASES, type Phase } from '../../retro/types';
import { PHASE_STOP, STOPS, type StopId } from '../ground/stops';

/** A phase's trail stop, or the crystal, which belongs to no phase. */
export type StationId = StopId | 'crystal';

export type StationOpen =
  | { readonly kind: 'board' }
  | { readonly kind: 'closed'; readonly opensIn: Phase }
  | { readonly kind: 'crystal' };

export interface StationSpot {
  readonly id: StationId;
  readonly phase: Phase | null;
  readonly position: { readonly x: number; readonly z: number };
  readonly radius: number;
}

/**
 * East of the ridge, where discussion happens: on land, outside the ridge's radius and
 * its benches, and clear of the tower pads, which grow away from it (station.test.ts).
 */
export const CRYSTAL: StationSpot = { id: 'crystal', phase: null, position: { x: 47, z: -26 }, radius: 4 };

/** One spot per trail phase, at its stop, then the crystal. `done` shares the summit with actions, so it adds none. */
export const SPOTS: readonly StationSpot[] = [
  ...OPEN_PHASES.map((phase): StationSpot => {
    const id = PHASE_STOP[phase];
    const { x, z, r } = STOPS[id];
    return { id, phase, position: { x, z }, radius: r };
  }),
  CRYSTAL,
];

// The world never re-encodes a phase rule: a station opens the board exactly when the
// board is already on a phase hosted at its stop, and the reducer gates every write behind that.
export function openFor(phase: Phase, view: Pick<PlayerView, 'phase'>): StationOpen {
  return PHASE_STOP[view.phase] === PHASE_STOP[phase] ? { kind: 'board' } : { kind: 'closed', opensIn: phase };
}

/** What a spot opens. The board follows this too (T86), so it stays free of the 3D components in the registry. */
export function openAt(spot: StationSpot, view: Pick<PlayerView, 'phase'>): StationOpen {
  return spot.phase === null ? { kind: 'crystal' } : openFor(spot.phase, view);
}

export function spotById(id: StationId): StationSpot {
  const spot = SPOTS.find((s) => s.id === id);
  if (!spot) throw new Error(`no station at ${id}`);
  return spot;
}

export const labelOf = (spot: StationSpot): string => (spot.phase === null ? 'the crystal' : PHASE_INFO[spot.phase].label);

/** The nearest station whose radius holds the point, or null between stations. */
export function stationAt<S extends StationSpot>(point: { readonly x: number; readonly z: number }, stations: readonly S[]): S | null {
  let best: S | null = null;
  let bestD = Infinity;
  for (const s of stations) {
    const d = Math.hypot(point.x - s.position.x, point.z - s.position.z);
    if (d <= s.radius && d < bestD) {
      best = s;
      bestD = d;
    }
  }
  return best;
}
