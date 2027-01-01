// The island look from the T33 hand-off. look.json is the one source of truth; this
// module only types it, so a palette change there recolours the game with no edit here.

import look from '../../../art/island/look.json';
import { columnOf, type ColumnColour, type ColumnId, type Format } from '../../retro/formats';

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
  sea: { opacity: look.sea.opacity, foam: { ...look.sea.foam, role: look.sea.foam.role as PaletteRole } },
} as const;

export interface ColumnLook {
  /** What the island paints: monoliths, card bands and tower blocks. */
  readonly role: PaletteRole;
  /** What the flat board uses under white text, and the edge under that. */
  readonly board: string;
  readonly shade: string;
}

// Checked against the names first, since the JSON types a role as any string.
const columns: Readonly<Record<ColumnColour, { readonly role: string; readonly board: string; readonly shade: string }>> = look.columns;
export const COLUMN_LOOK = columns as Readonly<Record<ColumnColour, ColumnLook>>;

export const roleOf = (format: Format, column: ColumnId): PaletteRole => COLUMN_LOOK[columnOf(format, column).colour].role;
