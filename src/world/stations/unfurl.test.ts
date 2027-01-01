import { expect, test } from 'vitest';
import look from '../../../art/island/look.json';
import { DURATION_MS } from '../motion/diff';
import { clothScale, openness } from './unfurl';

const steps = Array.from({ length: DURATION_MS.unfurl + 1 }, (_, ms) => ms);

test('the cloth opens from its roll past open by about 4%, and is within 1% at about 410 ms', () => {
  const open = steps.map((ms) => openness(ms));
  expect(open[0]).toBe(0);
  expect(Math.max(...open)).toBeGreaterThan(1.03);
  expect(Math.max(...open)).toBeLessThan(1.05);
  // motion.json `spring.notes` gives both numbers.
  const late = Math.max(...steps.filter((ms) => Math.abs(open[ms]! - 1) > 0.01));
  expect(late).toBeGreaterThan(350);
  expect(late).toBeLessThan(450);
  expect(Math.abs(open[DURATION_MS.unfurl - 1]! - 1)).toBeLessThan(1 / 400);
  expect(openness(Infinity)).toBe(1);
});

test('a furled cloth has the scale in look.json and an open one its own', () => {
  expect(clothScale(0)).toEqual(look.stations.summit.furled.scale);
  expect(clothScale(1)).toEqual([1, 1, 1]);
});
