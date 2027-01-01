import { describe, expect, test } from 'vitest';
import { DEFAULT_EXTRAS, EXTRAS, extrasDiff, parseExtras, parseExtrasPatch, sameExtras } from './extras';

describe('extras', () => {
  test('throw players defaults off and every other extra on', () => {
    expect(EXTRAS.filter((k) => !DEFAULT_EXTRAS[k])).toEqual(['throwPlayers']);
  });

  test('a patch takes known extras with boolean values only', () => {
    expect(parseExtrasPatch({ grab: false })).toEqual({ grab: false });
    expect(parseExtrasPatch({ throwPlayers: true, emotes: false })).toEqual({ throwPlayers: true, emotes: false });
    for (const bad of [{}, { grab: 'off' }, { grab: 1 }, { grab: false, eggs: false }, { toString: true }, [], null, 'grab', true]) {
      expect(parseExtrasPatch(bad)).toBeNull();
    }
  });

  test('a full set needs every extra as a boolean and ignores unknown keys', () => {
    expect(parseExtras(DEFAULT_EXTRAS)).toEqual(DEFAULT_EXTRAS);
    expect(parseExtras({ ...DEFAULT_EXTRAS, fireworks: true })).toEqual(DEFAULT_EXTRAS);
    const { grab: _, ...missing } = DEFAULT_EXTRAS;
    expect(parseExtras(missing)).toBeNull();
    expect(parseExtras({ ...DEFAULT_EXTRAS, grab: 'yes' })).toBeNull();
  });

  test('the diff holds only what differs from the defaults', () => {
    expect(extrasDiff(DEFAULT_EXTRAS)).toEqual({});
    expect(extrasDiff({ ...DEFAULT_EXTRAS, grab: false, throwPlayers: true })).toEqual({ grab: false, throwPlayers: true });
  });

  test('sameExtras compares values', () => {
    expect(sameExtras({ ...DEFAULT_EXTRAS }, DEFAULT_EXTRAS)).toBe(true);
    expect(sameExtras({ ...DEFAULT_EXTRAS, emotes: false }, DEFAULT_EXTRAS)).toBe(false);
    expect(sameExtras(null, DEFAULT_EXTRAS)).toBe(false);
    expect(sameExtras(null, null)).toBe(true);
  });
});
