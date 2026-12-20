// The island look from the T33 hand-off. look.json is the one source of truth; this
// module only types it, so a palette change there recolours the game with no edit here.

import look from '../../../art/island/look.json';
import type { Column } from '../../retro/types';

export type PaletteRole = keyof typeof look.palette;

export const PALETTE: Readonly<Record<PaletteRole, string>> = look.palette;

export interface SkyKey {
  readonly top: string;
  readonly horizon: string;
  readonly sun: string;
}

export const LOOK = {
  shading: {
    gradientMap: look.shading.gradientMap as readonly number[],
    ambient: look.shading.ambient,
    sun: look.shading.sun,
  },
  outline: { colour: look.outline.colour, terrain: look.outline.terrain },
  sky: {
    dawn: look.sky.dawn as SkyKey,
    day: look.sky.day as SkyKey,
    golden: look.sky.golden as SkyKey,
    fogNear: look.sky.fogNear,
    fogFar: look.sky.fogFar,
    sunSize: look.sky.sunSize,
  },
  sea: { opacity: look.sea.opacity },
} as const;

/** The reflection columns as the island paints them: monoliths, card bands and tower blocks. */
export const COLUMN_ROLE: Readonly<Record<Column, PaletteRole>> = { well: 'wentWell', improve: 'improve', ask: 'question' };
