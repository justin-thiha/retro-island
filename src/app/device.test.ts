import { afterEach, expect, test, vi } from 'vitest';
import { isPhone, readSignals } from './device';

afterEach(() => vi.unstubAllGlobals());

test.each([
  ['a phone', true, false, 390, true],
  ['a tablet', true, false, 820, false],
  ['a touch laptop', true, true, 800, false],
  ['a small touch laptop', true, true, 500, false],
  ['a desktop', false, true, 1440, false],
  ['a small screen with a mouse', false, true, 390, false],
  ['a touch screen at 599', true, false, 599, true],
  ['a touch screen at 600', true, false, 600, false],
])('%s', (_, coarsePrimary, anyFine, shortSide, phone) => {
  expect(isPhone({ coarsePrimary, anyFine, shortSide })).toBe(phone);
});

test.each([
  ['a phone held upright', ['(pointer: coarse)'], { width: 390, height: 844 }, true],
  ['a phone on its side', ['(pointer: coarse)'], { width: 844, height: 390 }, true],
  ['a touch laptop whose main pointer is a finger', ['(pointer: coarse)', '(any-pointer: fine)'], { width: 390, height: 844 }, false],
])('the browser reads %s', (_, matching, screen, phone) => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: matching.includes(query) }));
  vi.stubGlobal('screen', screen);
  expect(isPhone(readSignals())).toBe(phone);
});
