// The sky and light for a retro minute, per look.json `sky` and `light`. Colours mix in
// three's working (linear) space, as the look-dev lab does, so the game matches its renders.

import { Color, MathUtils, Vector3 } from 'three';
import { LOOK, PALETTE, type SkyKey } from './palette';

export const RETRO_MINUTES = 60;

export interface SkyState {
  readonly top: Color;
  readonly horizon: Color;
  readonly sunDisc: Color;
  /** Unit vector from the ground toward the sun. */
  readonly sunDir: Vector3;
  readonly sunIntensity: number;
  readonly sunColour: Color;
  readonly hemiSky: Color;
  readonly hemiGround: Color;
  readonly fog: Color;
}

const WHITE = new Color('#ffffff');
const GRASS = new Color(PALETTE.grassMid);

function mix(a: string, b: string, k: number): Color {
  return new Color(a).lerp(new Color(b), k);
}

export function skyAt(minute: number): SkyState {
  const t = MathUtils.clamp(minute, 0, RETRO_MINUTES) / RETRO_MINUTES;
  const { dawn, day, golden } = LOOK.sky;
  const [a, b, k]: [SkyKey, SkyKey, number] = t < 0.5 ? [dawn, day, t * 2] : [day, golden, (t - 0.5) * 2];
  const top = mix(a.top, b.top, k);
  const horizon = mix(a.horizon, b.horizon, k);
  const sunDisc = mix(a.sun, b.sun, k);
  const elevation = MathUtils.degToRad(7 + 53 * Math.sin(Math.PI * t) - 4 * t);
  const azimuth = MathUtils.degToRad(140 - 200 * t);
  return {
    top,
    horizon,
    sunDisc,
    sunDir: new Vector3(Math.cos(elevation) * Math.cos(azimuth), Math.sin(elevation), Math.cos(elevation) * Math.sin(azimuth)),
    sunIntensity: LOOK.shading.sun * (0.75 + 0.25 * Math.sin(Math.PI * t)),
    sunColour: sunDisc.clone().lerp(WHITE, 0.35),
    hemiSky: top.clone().lerp(WHITE, 0.55),
    hemiGround: horizon.clone().lerp(GRASS, 0.5),
    fog: horizon.clone(),
  };
}

/** Minutes since the retro started, 0 to 60. Before the start (null) it is dawn at the campfire. */
export function retroMinute(startedAt: number | null, now: number): number {
  if (startedAt === null) return 0;
  return MathUtils.clamp((now - startedAt) / 60_000, 0, RETRO_MINUTES);
}
