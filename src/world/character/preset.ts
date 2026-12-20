import spec from '../../../art/house-head/spec.json';
import { PALETTE, type Colour } from '../../net/protocol';

export type EyeStyle = 'square' | 'round' | 'arched';
export type DoorStyle = 'square' | 'round' | 'arched';

export interface Preset {
  readonly name: string;
  readonly colour: Colour;
  readonly eyeStyle: EyeStyle;
  readonly doorStyle: DoorStyle;
  readonly trim: string;
  readonly chimneyX: number;
  readonly glow: number;
}

const STYLES: readonly string[] = ['square', 'round', 'arched'];
const isStyle = (s: string): s is EyeStyle => STYLES.includes(s);

function presetFor(colour: Colour): Preset {
  const p = spec.presets.find((q) => q.colour === colour);
  if (!p || !isStyle(p.eyeStyle) || !isStyle(p.doorStyle)) throw new Error(`spec.json has no valid preset for ${colour}`);
  return { name: p.name, colour, eyeStyle: p.eyeStyle, doorStyle: p.doorStyle, trim: p.trim, chimneyX: p.chimneyX, glow: p.glow };
}

/** Every palette colour's preset from art/house-head/spec.json; a colour picks its character. */
export const PRESETS: Readonly<Record<Colour, Preset>> = Object.fromEntries(PALETTE.map((c) => [c, presetFor(c)])) as Record<Colour, Preset>;

export const HOUSE = spec.base.house;
export const ROOF_SHADE = spec.base.look.roofShade;
export const DOOR_SHADE = 0.45;
export const ACT_GAP = spec.base.motion.actGap;
export const IDLE = spec.idle;

/** Chimney stack centre relative to the head joint, by the formula in art/house-head/README.md. */
export function chimneyOffset(chimneyX: number): [number, number, number] {
  const x = chimneyX * HOUSE.width;
  const rh = HOUSE.width * HOUSE.roofPitch;
  const ow = HOUSE.width / 2 + HOUSE.roofOverhang;
  return [x, HOUSE.height + rh * (1 - Math.abs(x) / ow) + HOUSE.chimneyHeight / 2 - 0.04, -HOUSE.depth * 0.12];
}
