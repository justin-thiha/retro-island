import { expect, test } from 'vitest';
import { PALETTE } from '../net/protocol';
import { parseHexColour } from '../retro/rules';
import { contrastRatio, PLATE_INK, plateInk, relativeLuminance } from './plate';

const hex = (s: string) => parseHexColour(s)!;

test('relative luminance matches the WCAG endpoints', () => {
  expect(relativeLuminance(hex('#000000'))).toBe(0);
  expect(relativeLuminance(hex('#FFFFFF'))).toBeCloseTo(1, 10);
  expect(contrastRatio(hex('#000000'), hex('#FFFFFF'))).toBeCloseTo(21, 10);
});

test.each([...PALETTE])('palette colour %s gets the higher-contrast ink, at least 4.5 to 1', (c) => {
  const ink = plateInk(hex(c));
  const other = ink === PLATE_INK.dark ? PLATE_INK.light : PLATE_INK.dark;
  expect(contrastRatio(hex(c), ink)).toBeGreaterThanOrEqual(contrastRatio(hex(c), other));
  expect(contrastRatio(hex(c), ink)).toBeGreaterThanOrEqual(4.5);
});

test('a dark colour gets light ink', () => {
  expect(plateInk(hex('#1C2A4A'))).toBe(PLATE_INK.light);
  expect(plateInk(hex('#F9E08B'))).toBe(PLATE_INK.dark);
});
