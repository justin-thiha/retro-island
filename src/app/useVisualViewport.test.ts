import { expect, test } from 'vitest';
import { keyboardHeight } from './useVisualViewport';

test.each([
  ['no keyboard', 664, 664, 1, 0],
  ['an iPhone keyboard', 664, 328, 1, 336],
  ['a keyboard on a phone held sideways', 342, 143, 1, 199],
  ['a page zoomed to twice its size', 664, 332, 2, 0],
  ['a keyboard over a zoomed page', 664, 164, 2, 336],
  ['a zoom the browser rounds', 664, 442.67, 1.5, 0],
  ['a browser bar sliding in', 720, 664, 1, 0],
  ['a browser bar sliding away', 664, 720, 1, 0],
])('%s', (_, page, height, scale, covered) => {
  expect(keyboardHeight({ page, height, scale })).toBe(covered);
});
