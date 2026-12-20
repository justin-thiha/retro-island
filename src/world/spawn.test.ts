import { describe, expect, test } from 'vitest';
import { STOPS } from './ground/stops';
import { arrivalAt, ARRIVAL_SPREAD, initialSpawn } from './spawn';

describe('arrival', () => {
  test('the campfire has one fixed arrival point beside the fire', () => {
    const a = arrivalAt(STOPS.fire, () => 0.9);
    expect(a).toEqual(arrivalAt(STOPS.fire, () => 0.1));
    expect(Math.hypot(a.x - STOPS.fire.x, a.z - STOPS.fire.z)).toBeGreaterThan(ARRIVAL_SPREAD);
  });

  test.each(['signs', 'meadow', 'stack', 'ridge', 'summit'] as const)('arrivals at %s land within the spread of its centre', (id) => {
    for (const r of [0, 0.25, 0.999]) {
      const a = arrivalAt(STOPS[id], () => r);
      expect(Math.hypot(a.x - STOPS[id].x, a.z - STOPS[id].z)).toBeLessThanOrEqual(ARRIVAL_SPREAD);
    }
  });

  test('the first spawn is the server stop unless a dev fixture pins one', () => {
    const atMeadow = initialSpawn('', STOPS.meadow);
    expect(Math.hypot(atMeadow.x - STOPS.meadow.x, atMeadow.z - STOPS.meadow.z)).toBeLessThanOrEqual(ARRIVAL_SPREAD);
    expect(initialSpawn('?at=ridge', STOPS.meadow)).toMatchObject({ x: STOPS.ridge.x, z: STOPS.ridge.z });
  });
});
