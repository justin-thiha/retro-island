import { expect, test } from 'vitest';
import { teleportAlpha } from './teleport';

test('the screen is black on landing, holds briefly, then fades back to clear', () => {
  expect(teleportAlpha(-1)).toBe(0);
  expect(teleportAlpha(0)).toBe(1);
  expect(teleportAlpha(149)).toBe(1);
  const mid = teleportAlpha(400);
  expect(mid).toBeGreaterThan(0);
  expect(mid).toBeLessThan(1);
  expect(teleportAlpha(800)).toBe(0);
  expect(teleportAlpha(5_000)).toBe(0);
});
