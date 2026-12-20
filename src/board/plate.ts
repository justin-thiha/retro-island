// The author plate's ink, shared by the board and the world's cube plates.

import type { HexColour } from '../retro/types';

export const PLATE_INK = { dark: '#1E1B18', light: '#FFFFFF' } as const;
export type PlateInk = (typeof PLATE_INK)[keyof typeof PLATE_INK];

const channel = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

export function relativeLuminance(c: HexColour | PlateInk): number {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(c.slice(i, i + 2), 16) / 255)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: HexColour | PlateInk, b: HexColour | PlateInk): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

export function plateInk(c: HexColour): PlateInk {
  return contrastRatio(c, PLATE_INK.dark) >= contrastRatio(c, PLATE_INK.light) ? PLATE_INK.dark : PLATE_INK.light;
}
