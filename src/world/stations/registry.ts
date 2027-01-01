import type { ComponentType } from 'react';
import type { PlayerView } from '../../retro/project';
import { Campfire } from '../Campfire';
import type { Beats } from '../fx/useBeats';
import type { Ground } from '../ground/ground';
import { Signposts } from '../Signposts';
import { CrystalStation } from './CrystalStation';
import { Meadow, Summit } from './fixtures';
import { RidgeSign } from './RidgeSign';
import type { CrystalCubes } from './useCrystalCubes';
import { SPOTS, type StationId } from './station';

export interface StationProps {
  readonly view: PlayerView;
  readonly ground: Ground;
  readonly crystal: CrystalCubes;
  readonly beats: Beats;
}

const RENDER: Readonly<Record<StationId, ComponentType<StationProps>>> = {
  fire: Campfire,
  signs: Signposts,
  meadow: Meadow,
  // Its floor is laid with the trail (Terrain) and its towers move on with the phase (Towers).
  stack: () => null,
  ridge: RidgeSign,
  summit: Summit,
  crystal: CrystalStation,
};

/** What the world draws at each spot. The spots themselves are in station.ts, which the board reads without this. */
export const STATIONS = SPOTS.map(({ id }) => ({ id, Render: RENDER[id] }));
