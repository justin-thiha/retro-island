import type { ComponentType } from 'react';
import { PHASE_INFO } from '../../board/phases';
import type { PlayerView } from '../../retro/project';
import { Campfire } from '../Campfire';
import type { Ground } from '../ground/ground';
import { Signposts } from '../Signposts';
import { CrystalStation } from './CrystalStation';
import { Meadow, Ridge, StackingGround, Summit } from './fixtures';
import type { CrystalCubes } from './useCrystalCubes';
import { openFor, SPOTS, type StationId, type StationOpen, type StationSpot } from './station';

export type { StationId, StationOpen } from './station';

export interface StationProps {
  readonly view: PlayerView;
  readonly ground: Ground;
  readonly crystal: CrystalCubes;
}

export interface Station extends StationSpot {
  readonly label: string;
  readonly Render: ComponentType<StationProps>;
  open(view: PlayerView): StationOpen;
}

const RENDER: Readonly<Record<StationId, ComponentType<StationProps>>> = {
  fire: Campfire,
  signs: Signposts,
  meadow: Meadow,
  stack: StackingGround,
  ridge: Ridge,
  summit: Summit,
  crystal: CrystalStation,
};

/**
 * One station per phase, keyed by its stop, plus the crystal, which always opens the
 * board on its picker. Geometry comes from SPOTS, so the stops have one source.
 */
export const STATIONS: readonly Station[] = SPOTS.map((spot) => {
  const phase = spot.phase;
  return {
    ...spot,
    label: phase === null ? 'the crystal' : PHASE_INFO[phase].label,
    Render: RENDER[spot.id],
    open: (view: PlayerView): StationOpen => (phase === null ? { kind: 'crystal' } : openFor(phase, view)),
  };
});

export function stationById(id: StationId): Station {
  const station = STATIONS.find((s) => s.id === id);
  if (!station) throw new Error(`no station at ${id}`);
  return station;
}
