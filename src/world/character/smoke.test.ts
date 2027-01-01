import { expect, it } from 'vitest';
import { smokeRuns } from './Smoke';

const at = (...zs: number[]) => zs.map((z) => ({ z }));

it('draws all the smoke at once when nothing translucent stands among it', () => {
  expect(smokeRuns(at(0.9, 0.5, 0.2), [])).toEqual([at(0.9, 0.5, 0.2)]);
  expect(smokeRuns(at(0.9, 0.5, 0.2), [0.95, 0.1])).toEqual([at(0.9, 0.5, 0.2)]);
});

it('splits the smoke round each thing that stands among it', () => {
  expect(smokeRuns(at(0.9, 0.5, 0.2), [0.3, 0.7])).toEqual([at(0.9), at(0.5), at(0.2)]);
  expect(smokeRuns(at(0.9, 0.5, 0.2), [0.6, 0.7])).toEqual([at(0.9), at(0.5, 0.2)]);
});

it('draws nothing for no smoke', () => {
  expect(smokeRuns([], [0.5])).toEqual([]);
});
