import { expect, test } from 'vitest';
import fx from '../../../art/motion/fx.json';
import { gauge, reach, type Outline } from './iris';

const HOUSE = fx.covers.teleport.outline as unknown as Outline;

test('the gauge is 1 along the outline, and grows in step with the distance from its centre', () => {
  // The chimney's near corner stands behind the roof, as seen from the centre.
  const notch = ([x, y]: readonly [number, number]) => x === 0.2 && y === 0.95;
  for (const [x, y] of HOUSE.filter((p) => !notch(p))) {
    expect(gauge(HOUSE, x, y)).toBeCloseTo(1, 3);
    expect(gauge(HOUSE, 3 * x, 3 * y)).toBeCloseTo(3, 3);
  }
  // Halfway along the floor.
  expect(gauge(HOUSE, 0, -0.85)).toBeCloseTo(1, 3);
});

test('the iris starts past every edge of the screen, wherever the player is on it', () => {
  for (const aspect of [0.46, 1, 1.78, 2.4]) {
    for (const [cx, cy] of [[0.5, 0.5], [0, 0], [1, 0.3], [0.2, 1]] as const) {
      const far = reach(HOUSE, cx, cy, aspect);
      for (let k = 0; k <= 1; k += 1 / 1000) {
        for (const [u, v] of [[k, 0], [k, 1], [0, k], [1, k]] as const) {
          expect(gauge(HOUSE, (u - cx) * 2 * aspect, (v - cy) * 2), `${aspect} ${cx} ${cy} ${k}`).toBeLessThanOrEqual(far);
        }
      }
    }
  }
});
