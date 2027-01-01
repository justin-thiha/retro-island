// The sky and light for a retro minute, per look.json `sky` and `light`. Colours mix in
// three's working (linear) space, as the look-dev lab does, so the game matches its renders.

import { Color, MathUtils, Vector3 } from 'three';
import { LOOK, PALETTE, type SkyKey } from './palette';

export const RETRO_MINUTES = 60;

/** Rewritten in place by `skyAt`, so a frame allocates nothing. */
export interface SkyState {
  readonly top: Color;
  readonly horizon: Color;
  readonly sunDisc: Color;
  /** Unit vector from the ground toward the sun. */
  readonly sunDir: Vector3;
  sunIntensity: number;
  readonly sunColour: Color;
  readonly hemiSky: Color;
  readonly hemiGround: Color;
  readonly fog: Color;
}

const WHITE = new Color('#ffffff');
const GRASS = new Color(PALETTE.grassMid);

const key = (k: SkyKey) => ({ top: new Color(k.top), horizon: new Color(k.horizon), sun: new Color(k.sun) });
const DAWN = key(LOOK.sky.dawn);
const DAY = key(LOOK.sky.day);
const GOLDEN = key(LOOK.sky.golden);

export function createSky(): SkyState {
  return {
    top: new Color(),
    horizon: new Color(),
    sunDisc: new Color(),
    sunDir: new Vector3(),
    sunIntensity: 0,
    sunColour: new Color(),
    hemiSky: new Color(),
    hemiGround: new Color(),
    fog: new Color(),
  };
}

export function skyAt(minute: number, out: SkyState): SkyState {
  const t = MathUtils.clamp(minute, 0, RETRO_MINUTES) / RETRO_MINUTES;
  const a = t < 0.5 ? DAWN : DAY;
  const b = t < 0.5 ? DAY : GOLDEN;
  const k = t < 0.5 ? t * 2 : (t - 0.5) * 2;
  // The last term holds the late sun above the mountain, so the lower stops end in sunlight.
  const elevation = MathUtils.degToRad(7 + 53 * Math.sin(Math.PI * t) - 4 * t + 21 * Math.max(0, 2 * t - 1) ** 2);
  const azimuth = MathUtils.degToRad(140 - 200 * t);
  out.top.copy(a.top).lerp(b.top, k);
  out.horizon.copy(a.horizon).lerp(b.horizon, k);
  out.sunDisc.copy(a.sun).lerp(b.sun, k);
  out.sunDir.set(Math.cos(elevation) * Math.cos(azimuth), Math.sin(elevation), Math.cos(elevation) * Math.sin(azimuth));
  out.sunIntensity = LOOK.shading.sun * (0.75 + 0.25 * Math.sin(Math.PI * t));
  out.sunColour.copy(out.sunDisc).lerp(WHITE, 0.35);
  out.hemiSky.copy(out.top).lerp(WHITE, 0.55);
  out.hemiGround.copy(out.horizon).lerp(GRASS, 0.5);
  out.fog.copy(out.horizon);
  return out;
}

/** Minutes since the retro started, 0 to 60. Before the start (null) it is dawn at the campfire. */
export function retroMinute(startedAt: number | null, now: number): number {
  if (startedAt === null) return 0;
  return MathUtils.clamp((now - startedAt) / 60_000, 0, RETRO_MINUTES);
}
