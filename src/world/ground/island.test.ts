import { expect, test } from 'vitest';
import { distanceToTrail } from './ground';
import { CROWNS, islandGround, islandScatter, ISLAND } from './island';
import { HORIZON_ISLANDS } from './height';
import { proceduralGround } from './procedural';
import { STOP_ORDER, STOPS } from './stops';

test('the scatter is deterministic', () => {
  expect(islandScatter(proceduralGround)).toEqual(ISLAND);
});

test('trees stand on dry land off the trail and the stops, pines only up the mountain', () => {
  expect(ISLAND.trees.length).toBeGreaterThan(100);
  for (const t of ISLAND.trees) {
    expect(islandGround.isWater(t.x, t.z)).toBe(false);
    expect(t.y).toBeCloseTo(islandGround.heightAt(t.x, t.z), 9);
    expect(distanceToTrail(islandGround, t.x, t.z)).toBeGreaterThan(5);
    for (const id of STOP_ORDER) expect(Math.hypot(t.x - STOPS[id].x, t.z - STOPS[id].z)).toBeGreaterThan(STOPS[id].r * 1.5);
    expect(t.kind).toBe(t.y > 12 ? 'pine' : 'round');
  }
  expect(new Set(ISLAND.trees.map((t) => t.kind))).toEqual(new Set(['round', 'pine']));
});

test('every drawn rock and trunk blocks the player, and nothing blocks the trail', () => {
  for (const r of ISLAND.rocks) expect(islandGround.colliders).toContainEqual({ x: r.x, z: r.z, r: r.r });
  for (const t of ISLAND.trees) expect(islandGround.colliders.some((c) => c.x === t.x && c.z === t.z && c.r > 0.2)).toBe(true);
  for (const c of islandGround.colliders) expect(distanceToTrail(islandGround, c.x, c.z)).toBeGreaterThan(c.r + 4);
});

test('the island keeps the procedural heightfield and trail', () => {
  expect(islandGround.trail).toBe(proceduralGround.trail);
  expect(islandGround.heightAt(STOPS.meadow.x, STOPS.meadow.z)).toBe(proceduralGround.heightAt(STOPS.meadow.x, STOPS.meadow.z));
});

test('clouds float high above the island and drift', () => {
  expect(ISLAND.clouds).toHaveLength(9);
  for (const c of ISLAND.clouds) {
    expect(c.y).toBeGreaterThanOrEqual(70);
    expect(c.speed).toBeGreaterThan(0);
    expect(c.puffs.length).toBeGreaterThanOrEqual(4);
  }
});

test('every horizon island stands out of the sea beyond the terrain square, with its trees on it', () => {
  for (const h of HORIZON_ISLANDS) {
    expect(Math.max(Math.abs(h.x), Math.abs(h.z)) - h.r * 1.12).toBeGreaterThan(140);
    expect(islandGround.isWater(h.x, h.z)).toBe(false);
    expect(islandGround.heightAt(h.x, h.z)).toBeGreaterThan(h.peak - 1.5);
    expect(islandGround.isWater(h.x + h.r + 1, h.z)).toBe(true);
    const on = ISLAND.trees.filter((t) => Math.hypot(t.x - h.x, t.z - h.z) < h.r);
    expect(on).toHaveLength(h.trees);
    for (const t of on) expect(t.kind).toBe('round');
  }
});

test('every crown is a candy colour from look.json, and the colours mix across both kinds', () => {
  expect(new Set(ISLAND.trees.map((t) => t.crown))).toEqual(new Set(CROWNS));
  const kinds = (kind: 'round' | 'pine') => new Set(ISLAND.trees.filter((t) => t.kind === kind).map((t) => t.crown)).size;
  expect(kinds('round')).toBe(CROWNS.length);
  expect(kinds('pine')).toBeGreaterThanOrEqual(CROWNS.length / 2);
});

test('the shed stands off the trail and the stops on dry, gentle ground, blocks the player, and no tree grows through it', () => {
  const s = ISLAND.shed;
  expect(islandGround.isWater(s.x, s.z)).toBe(false);
  expect(distanceToTrail(islandGround, s.x, s.z)).toBeGreaterThan(s.r + 5);
  for (const id of STOP_ORDER) expect(Math.hypot(s.x - STOPS[id].x, s.z - STOPS[id].z)).toBeGreaterThan(STOPS[id].r * 1.5 + s.r);
  expect(s.floor - s.base).toBeLessThan(1);
  expect(islandGround.colliders).toContainEqual({ x: s.x, z: s.z, r: s.r });
  for (const t of ISLAND.trees) expect(Math.hypot(t.x - s.x, t.z - s.z)).toBeGreaterThan(s.r + 2);
  for (const c of proceduralGround.colliders) expect(Math.hypot(c.x - s.x, c.z - s.z)).toBeGreaterThan(c.r + s.r);
  // The door faces the trail.
  const to = { x: Math.sin(s.yaw), z: Math.cos(s.yaw) };
  const p = islandGround.trail.reduce((b, q) => (Math.hypot(q.x - s.x, q.z - s.z) < Math.hypot(b.x - s.x, b.z - s.z) ? q : b));
  const d = Math.hypot(p.x - s.x, p.z - s.z);
  expect((to.x * (p.x - s.x) + to.z * (p.z - s.z)) / d).toBeCloseTo(1, 6);
});

test('the shed stays out of the walk inland from the beach spawn', () => {
  // The default spawn faces (0.71, -0.71) from beside the campfire; walk features hold W that way.
  for (let d = 0; d <= 40; d += 1) {
    const x = STOPS.fire.x + 7 + Math.SQRT1_2 * d;
    const z = STOPS.fire.z + 8 - Math.SQRT1_2 * d;
    expect(Math.hypot(x - ISLAND.shed.x, z - ISLAND.shed.z)).toBeGreaterThan(ISLAND.shed.r + 3);
  }
});
