// The pure half of the summit printout: where the cloud hangs, which way the sheet faces and
// how far it has fed. No three.js, so it unit-tests in node.

import type { Ground } from './ground/ground';
import { STOPS } from './ground/stops';

/** Cut at G3 by setting this false: the sheet then hangs complete from the first frame. */
export const ANIMATE_FEED = true;
export const FEED_MS = 8_000;

/** One page of the sheet, in metres. Pages hang side by side, so the sheet is `width * pages` wide. */
export const SHEET = { width: 6, height: 11 } as const;

const { x: sx, z: sz } = STOPS.summit;
const { x: rx, z: rz } = STOPS.ridge;
const away = Math.hypot(sx - rx, sz - rz);
/** Unit vector from the ridge to the summit: the way players arrive. */
const ux = (sx - rx) / away;
const uz = (sz - rz) / away;

/**
 * Where the cloud would stand: past the summit and off to the side away from the pole's flag,
 * so neither hides the sheet. `placePrintout` moves it off the peak if the peak is here.
 */
export const CLOUD_SPOT = { x: sx + ux * 2 + uz * 6.5, z: sz + uz * 2 - ux * 6.5 } as const;

/** How high the cloud floats over the ground under it, so the sheet's foot clears the grass. */
export const CLOUD_LIFT = SHEET.height + 2.4;

/** The closest the sheet hangs to the peak, so a reader standing there sees a whole page. */
export const PEAK_CLEAR = SHEET.width / 2 + 1.5;

export interface Point {
  readonly x: number;
  readonly z: number;
}

/**
 * The summit's highest point, read off the height field around `centre`. The summit is levelled
 * flat, so this is the middle of every sample within a centimetre of the top.
 */
export function peakOf(heightAt: Ground['heightAt'], centre: Point = STOPS.summit, radius = 20, step = 0.5): Point & { readonly y: number } {
  const samples: { x: number; z: number; h: number }[] = [];
  let top = -Infinity;
  for (let dx = -radius; dx <= radius; dx += step) {
    for (let dz = -radius; dz <= radius; dz += step) {
      if (dx * dx + dz * dz > radius * radius) continue;
      const x = centre.x + dx;
      const z = centre.z + dz;
      const h = heightAt(x, z);
      samples.push({ x, z, h });
      top = Math.max(top, h);
    }
  }
  const high = samples.filter((s) => s.h >= top - 0.01);
  const x = high.reduce((a, s) => a + s.x, 0) / high.length;
  const z = high.reduce((a, s) => a + s.z, 0) / high.length;
  return { x, z, y: heightAt(x, z) };
}

export interface Placement extends Point {
  /** Turns the sheet's printed face (local +z) towards the peak. */
  readonly yaw: number;
  readonly peak: Point & { readonly y: number };
}

/**
 * The cloud's spot and turn: its sheet's printed face points at the peak, so someone standing
 * on top reads it the right way round. A spot on the peak itself moves out along the trail
 * coming up, to PEAK_CLEAR away.
 */
export function placePrintout(ground: Pick<Ground, 'heightAt' | 'trail'>, spot: Point = CLOUD_SPOT): Placement {
  const peak = peakOf(ground.heightAt);
  let { x, z } = spot;
  if (Math.hypot(x - peak.x, z - peak.z) < PEAK_CLEAR) {
    const below = [...ground.trail].reverse().find((p) => Math.hypot(p.x - peak.x, p.z - peak.z) >= PEAK_CLEAR) ?? STOPS.ridge;
    const d = Math.hypot(below.x - peak.x, below.z - peak.z);
    x = peak.x + ((below.x - peak.x) / d) * PEAK_CLEAR;
    z = peak.z + ((below.z - peak.z) / d) * PEAK_CLEAR;
  }
  return { x, z, yaw: Math.atan2(peak.x - x, peak.z - z), peak };
}

const PUFFS: readonly (readonly [number, number, number, number])[] = [
  [0, 0, 0, 2.2],
  [-2.3, -0.3, 0.2, 1.6],
  [2.4, -0.2, -0.1, 1.7],
  [-1.1, 0.9, -0.4, 1.5],
  [1.2, 1, 0.3, 1.4],
  [0.2, -0.6, 1, 1.3],
];

/** The cloud's puffs as `[x, y, z, radius]`: one bank above each page, so a wider sheet still hangs from cloud. */
export function cloudPuffs(pages: number): (readonly [number, number, number, number])[] {
  return Array.from({ length: pages }, (_, p) => (p - (pages - 1) / 2) * SHEET.width).flatMap((dx) =>
    PUFFS.map(([x, y, z, r]) => [x + dx, y, z, r] as const),
  );
}

/** How much of the sheet has fed out, 0 to 1. Static when the feed is cut or motion is reduced. */
export function fedFraction(elapsedMs: number, animate: boolean): number {
  if (!animate) return 1;
  return Math.min(1, Math.max(0, elapsedMs / FEED_MS));
}
