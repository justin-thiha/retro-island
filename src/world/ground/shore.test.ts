import { expect, test } from 'vitest';
import { LOOK, PALETTE } from '../look/palette';
import { WHIRLPOOL } from '../whirlpool';
import { HORIZON_ISLANDS } from './height';
import { proceduralGround } from './procedural';
import { bakeShore, foamTime, shoreDistance, waterline, type Segment } from './shore';
import { landGeometry } from './Terrain';

const land = landGeometry(proceduralGround).painted.getAttribute('position').array;
const field = bakeShore(land);
const segments = waterline(land);
const WIDTH = LOOK.sea.foam.width;

const middle = ([x0, z0, x1, z1]: Segment) => ({ x: (x0 + x1) / 2, z: (z0 + z1) / 2 });
const nearest = (x: number, z: number) =>
  Math.min(...segments.map(([x0, z0, x1, z1]) => {
    const [dx, dz] = [x1 - x0, z1 - z0];
    const k = Math.min(1, Math.max(0, ((x - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - x0 - k * dx, z - z0 - k * dz);
  }));

/** Metres from each outer-shore segment, square to it, until `inBand` ends. Without `coves`, shores that face another one are left out: two bands meet there. */
function bandWidths(inBand: (x: number, z: number) => boolean, coves = false): number[] {
  const out: number[] = [];
  for (const s of segments) {
    const m = middle(s);
    if (Math.hypot(m.x, m.z) > 140) continue;
    const len = Math.hypot(s[2] - s[0], s[3] - s[1]);
    if (len < 0.05) continue;
    let [nx, nz] = [(s[3] - s[1]) / len, (s[0] - s[2]) / len];
    if (shoreDistance(field, m.x + nx, m.z + nz) < shoreDistance(field, m.x - nx, m.z - nz)) [nx, nz] = [-nx, -nz];
    if (!coves && nearest(m.x + nx * 4, m.z + nz * 4) < 3.5) continue;
    let d = 0;
    while (d < 20 && inBand(m.x + nx * d, m.z + nz * d)) d += 0.05;
    out.push(d);
  }
  return out;
}

test('distance is nothing at the drawn waterline and matches the metres out to sea', () => {
  expect(segments.length).toBeGreaterThan(500);
  for (const s of segments) {
    const m = middle(s);
    expect(Math.abs(shoreDistance(field, m.x, m.z))).toBeLessThan(0.25);
  }
  for (let k = 0; k < 400; k++) {
    const [r, a] = [80 + (k % 20) * 3, k * 2.4];
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    const true_ = nearest(x, z);
    const d = shoreDistance(field, x, z);
    if (d > 0) expect(Math.abs(d - Math.min(true_, field.far))).toBeLessThan(0.25);
  }
  expect(shoreDistance(field, 0, 0)).toBe(field.near);
  expect(shoreDistance(field, 600, 0)).toBe(field.far);
});

test('the band is as wide on a shallow beach as on a steep one, where a depth band is not', () => {
  const even = bandWidths((x, z) => shoreDistance(field, x, z) < WIDTH);
  expect(even.length).toBeGreaterThan(200);
  expect(Math.min(...even)).toBeGreaterThan(WIDTH * 0.75);
  expect(Math.max(...even)).toBeLessThan(WIDTH * 1.25);
  const evenShare = (widths: number[]) => widths.filter((w) => w > WIDTH * 0.75 && w < WIDTH * 1.25).length / widths.length;
  expect(evenShare(bandWidths((x, z) => shoreDistance(field, x, z) < WIDTH, true))).toBeGreaterThan(0.95);
  const byDepth = bandWidths((x, z) => proceduralGround.heightAt(x, z) > -0.3);
  expect(Math.max(...byDepth)).toBeGreaterThan(WIDTH * 1.25);
  expect(evenShare(byDepth)).toBeLessThan(0.5);
});

test('every horizon island has a band all the way round', () => {
  for (const h of HORIZON_ISLANDS) {
    for (let k = 0; k < 36; k++) {
      const a = (k / 36) * Math.PI * 2;
      const crossed = Array.from({ length: 400 }, (_, i) => shoreDistance(field, h.x + Math.cos(a) * i * 0.1, h.z + Math.sin(a) * i * 0.1));
      expect(crossed.some((d) => d > 0 && d < WIDTH), `${h.name} at ${k * 10} degrees`).toBe(true);
    }
  }
});

test('the hole for the whirlpool is no shore: its rim is as far from land as the island says, and further than the band', () => {
  for (let k = 0; k < 72; k++) {
    const a = (k / 72) * Math.PI * 2;
    const at = (r: number) => shoreDistance(field, WHIRLPOOL.x + Math.cos(a) * r, WHIRLPOOL.z + Math.sin(a) * r);
    // Its nearest shore is the island's, so the hole in the sea is no shore of its own.
    const land = nearest(WHIRLPOOL.x + Math.cos(a) * WHIRLPOOL.radius, WHIRLPOOL.z + Math.sin(a) * WHIRLPOOL.radius);
    expect(Math.abs(at(WHIRLPOOL.radius) - Math.min(land, field.far))).toBeLessThan(0.25);
    expect(at(WHIRLPOOL.radius)).toBeGreaterThan(WIDTH);
    expect(Math.abs(at(WHIRLPOOL.radius + 0.5) - at(WHIRLPOOL.radius - 0.5))).toBeLessThan(1.2);
  }
});

test('the same land gives the same field', () => {
  expect(Buffer.compare(bakeShore(land).data, field.data)).toBe(0);
});

test('the foam is painted from the palette', () => {
  expect(PALETTE).toHaveProperty(LOOK.sea.foam.role);
});

test('the foam clock runs at the speed of the look and stops under reduced motion', () => {
  expect(foamTime(10, 0.5, 0.6, false)).toBeCloseTo(10.3);
  expect(foamTime(10, 0.5, 0.6, true)).toBe(10);
});
