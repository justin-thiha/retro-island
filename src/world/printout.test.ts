import { describe, expect, test } from 'vitest';
import type { Ground } from './ground/ground';
import { islandGround } from './ground/island';
import { STOPS } from './ground/stops';
import { CLOUD_LIFT, CLOUD_SPOT, cloudPuffs, FEED_MS, fedFraction, PEAK_CLEAR, peakOf, placePrintout, SHEET } from './printout';
import { MAX_PAGES } from './sheetLayout';

/** Which way the printed face points: local +z turned by `yaw`. */
const facing = (yaw: number) => ({ x: Math.sin(yaw), z: Math.cos(yaw) });

/** A cone peaking at `top`, with a straight trail running up to it from the south. */
function cone(top: { x: number; z: number }): Pick<Ground, 'heightAt' | 'trail'> {
  return {
    heightAt: (x, z) => 40 - Math.hypot(x - top.x, z - top.z),
    trail: Array.from({ length: 21 }, (_, i) => ({ x: top.x, z: top.z + 20 - i })),
  };
}

describe('fedFraction', () => {
  test('feeds over FEED_MS and then hangs complete; static when animation is off', () => {
    expect(fedFraction(0, true)).toBe(0);
    expect(fedFraction(FEED_MS / 2, true)).toBe(0.5);
    expect(fedFraction(FEED_MS * 3, true)).toBe(1);
    expect(fedFraction(0, false)).toBe(1);
  });
});

describe('peakOf', () => {
  test('finds the highest point of the height field near the summit', () => {
    const top = { x: STOPS.summit.x + 3, z: STOPS.summit.z - 4 };
    const peak = peakOf(cone(top).heightAt);
    expect(peak.x).toBeCloseTo(top.x, 5);
    expect(peak.z).toBeCloseTo(top.z, 5);
    expect(peak.y).toBeCloseTo(40, 5);
  });

  test("on the island it is the middle of the summit's level top", () => {
    const peak = peakOf(islandGround.heightAt);
    expect(Math.hypot(peak.x - STOPS.summit.x, peak.z - STOPS.summit.z)).toBeLessThan(0.5);
    for (const [dx, dz] of [[6, 0], [0, 6], [-6, 0], [0, -6]] as const) {
      expect(islandGround.heightAt(peak.x + dx, peak.z + dz)).toBeLessThanOrEqual(peak.y + 1e-9);
    }
  });
});

describe('placePrintout', () => {
  test("the printed face points at the peak, wherever the peak is", () => {
    const top = { x: STOPS.summit.x - 2, z: STOPS.summit.z + 3 };
    const at = placePrintout(cone(top));
    expect([at.x, at.z]).toEqual([CLOUD_SPOT.x, CLOUD_SPOT.z]);
    const d = Math.hypot(top.x - at.x, top.z - at.z);
    const f = facing(at.yaw);
    expect(f.x).toBeCloseTo((top.x - at.x) / d, 5);
    expect(f.z).toBeCloseTo((top.z - at.z) / d, 5);
  });

  test('a spot on the peak moves just off it, down the trail, and still faces it', () => {
    const top = { x: CLOUD_SPOT.x, z: CLOUD_SPOT.z };
    const at = placePrintout(cone(top));
    expect(Math.hypot(at.x - top.x, at.z - top.z)).toBeCloseTo(PEAK_CLEAR, 5);
    expect(at.x).toBeCloseTo(top.x, 5);
    expect(at.z).toBeGreaterThan(top.z);
    const f = facing(at.yaw);
    expect(f.x).toBeCloseTo(0, 5);
    expect(f.z).toBeCloseTo(-1, 5);
  });

  test('on the island it hangs beside the summit, clear of the peak, with every page above the ground', () => {
    const at = placePrintout(islandGround);
    const d = Math.hypot(at.x - at.peak.x, at.z - at.peak.z);
    expect(d).toBeGreaterThanOrEqual(PEAK_CLEAR);
    expect(Math.hypot(at.x - STOPS.summit.x, at.z - STOPS.summit.z)).toBeLessThan(STOPS.summit.r);
    const foot = islandGround.heightAt(at.x, at.z) + CLOUD_LIFT - 1.2 - SHEET.height;
    const across = { x: Math.cos(at.yaw), z: -Math.sin(at.yaw) };
    const half = (SHEET.width * MAX_PAGES) / 2;
    for (let s = -half; s <= half; s += 0.5) {
      expect(islandGround.heightAt(at.x + across.x * s, at.z + across.z * s)).toBeLessThan(foot);
    }
  });
});

describe('cloudPuffs', () => {
  test('one bank of puffs over each page, centred on the sheet', () => {
    expect(cloudPuffs(1)).toHaveLength(6);
    const three = cloudPuffs(3);
    expect(three).toHaveLength(18);
    const shifted = (dx: number) => cloudPuffs(1).map(([x, y, z, r]) => [x + dx, y, z, r]);
    expect(three.slice(0, 6)).toEqual(shifted(-SHEET.width));
    expect(three.slice(6, 12)).toEqual(shifted(0));
    expect(three.slice(12)).toEqual(shifted(SHEET.width));
  });
});
