import { expect, test } from 'vitest';
import { frameSeconds } from './frameSeconds';

test('a frame moves time on by its delta, and the one left over when the canvas stops by nothing', () => {
  expect(frameSeconds({ frameloop: 'always' }, 0.016)).toBe(0.016);
  expect(frameSeconds({ frameloop: 'demand' }, 0.033)).toBe(0.033);
  // R3F hands that last frame the page's age in milliseconds.
  expect(frameSeconds({ frameloop: 'never' }, 59_690)).toBe(0);
});
