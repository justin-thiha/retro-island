import { expect, test } from 'vitest';
import { heightAt, SWIM_FLOOR } from './ground/height';
import { STOPS } from './ground/stops';
import { nearestDeepWater, nearWhirlpool, PROMPT_REACH, WHIRLPOOL } from './whirlpool';

const fromSummit = (p: { x: number; z: number }) => Math.hypot(p.x - STOPS.summit.x, p.z - STOPS.summit.z);

test('the whirlpool turns in deep water right next to the summit', () => {
  expect(heightAt(WHIRLPOOL.x, WHIRLPOOL.z)).toBeLessThan(SWIM_FLOOR);
  for (let k = 0; k < 32; k++) {
    const a = (k / 32) * Math.PI * 2;
    expect(heightAt(WHIRLPOOL.x + Math.cos(a) * WHIRLPOOL.radius, WHIRLPOOL.z + Math.sin(a) * WHIRLPOOL.radius)).toBeLessThan(SWIM_FLOOR);
  }
  expect(fromSummit(WHIRLPOOL)).toBeLessThan(80);
  expect(WHIRLPOOL.core).toBeLessThan(WHIRLPOOL.radius);
});

test('no deep-water spot is nearer the summit than the one chosen', () => {
  // Any point a whole metre nearer the summit is either land or too close to land for the swirl.
  const nearer = nearestDeepWater(STOPS.summit, WHIRLPOOL.radius);
  expect(nearer).toEqual({ x: WHIRLPOOL.x, z: WHIRLPOOL.z });
  for (let k = 0; k < 64; k++) {
    const a = (k / 64) * Math.PI * 2;
    const d = fromSummit(WHIRLPOOL) - 1;
    const p = { x: STOPS.summit.x + Math.cos(a) * d, z: STOPS.summit.z + Math.sin(a) * d };
    const deep = [0, 0.5, 1].every((f) =>
      Array.from({ length: 16 }, (_, j) => (j / 16) * Math.PI * 2).every(
        (b) => heightAt(p.x + Math.cos(b) * WHIRLPOOL.radius * f, p.z + Math.sin(b) * WHIRLPOOL.radius * f) < SWIM_FLOOR,
      ),
    );
    expect(deep).toBe(false);
  }
});

test('the prompt reaches the nearest dry shore', () => {
  let shore = Infinity;
  for (let d = 0; d < PROMPT_REACH && shore === Infinity; d += 0.5) {
    for (let k = 0; k < 64; k++) {
      const a = (k / 64) * Math.PI * 2;
      if (heightAt(WHIRLPOOL.x + Math.cos(a) * d, WHIRLPOOL.z + Math.sin(a) * d) > -0.5) shore = d;
    }
  }
  expect(shore).toBeLessThan(PROMPT_REACH - 3);
  expect(nearWhirlpool(WHIRLPOOL, { x: WHIRLPOOL.x + shore + 1, z: WHIRLPOOL.z })).toBe(true);
  expect(nearWhirlpool(WHIRLPOOL, STOPS.summit)).toBe(fromSummit(WHIRLPOOL) < PROMPT_REACH);
});
