import { expect, test } from 'vitest';
import { DEFAULT_SETTINGS, loadSettings, saveSettings, SETTINGS_KEY } from './settings';

const UNTOUCHED = { reduceMotion: false, quality: 'auto', fell: false, islandOnPhone: false } as const;

function memory(initial?: string) {
  const data = new Map<string, string>(initial === undefined ? [] : [[SETTINGS_KEY, initial]]);
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

test('defaults are 75 degrees first person, 55 orbit, sensitivity 1 and sound on when nothing is stored', () => {
  expect(loadSettings(() => memory())).toEqual({ fov: 75, orbitFov: 55, sensitivity: 1, sound: true, ...UNTOUCHED });
});

test('settings round-trip through storage', () => {
  const store = memory();
  saveSettings(() => store, { fov: 92, orbitFov: 48, sensitivity: 1.6, sound: false, ...UNTOUCHED });
  expect(loadSettings(() => store)).toEqual({ fov: 92, orbitFov: 48, sensitivity: 1.6, sound: false, ...UNTOUCHED });
});

test('stored values outside the ranges are clamped to 60 to 100 and 0.2 to 3', () => {
  expect(loadSettings(() => memory('{"fov":30,"orbitFov":10,"sensitivity":9}'))).toEqual({ fov: 60, orbitFov: 40, sensitivity: 3, sound: true, ...UNTOUCHED });
  expect(loadSettings(() => memory('{"fov":140,"orbitFov":140,"sensitivity":0}'))).toEqual({ fov: 100, orbitFov: 90, sensitivity: 0.2, sound: true, ...UNTOUCHED });
});

test('a missing or malformed field falls back to its default alone', () => {
  expect(loadSettings(() => memory('{"fov":"wide","sensitivity":2}'))).toEqual({ fov: 75, orbitFov: 55, sensitivity: 2, sound: true, ...UNTOUCHED });
  expect(loadSettings(() => memory('{"fov":80}'))).toEqual({ fov: 80, orbitFov: 55, sensitivity: 1, sound: true, ...UNTOUCHED });
  expect(loadSettings(() => memory('{"fov":null,"sensitivity":1e999}'))).toEqual(DEFAULT_SETTINGS);
});

test('bad JSON or a non-object gives the defaults', () => {
  expect(loadSettings(() => memory('{not json'))).toEqual(DEFAULT_SETTINGS);
  expect(loadSettings(() => memory('[90, 2]'))).toEqual(DEFAULT_SETTINGS);
  expect(loadSettings(() => memory('null'))).toEqual(DEFAULT_SETTINGS);
});

test('blocked storage gives the defaults and saving does not throw', () => {
  const blocked = () => {
    throw new Error('SecurityError');
  };
  expect(loadSettings(blocked)).toEqual(DEFAULT_SETTINGS);
  expect(() => saveSettings(blocked, { fov: 90, orbitFov: 55, sensitivity: 2, sound: true, ...UNTOUCHED })).not.toThrow();
});

test('settings saved before the orbit had its own field of view keep their first-person value', () => {
  expect(loadSettings(() => memory('{"fov":100,"sensitivity":1.4}'))).toEqual({ fov: 100, orbitFov: 55, sensitivity: 1.4, sound: true, ...UNTOUCHED });
});

test('sound stays off once turned off, and is on for settings saved before it existed or holding anything but a boolean', () => {
  expect(loadSettings(() => memory('{"sound":false}')).sound).toBe(false);
  expect(loadSettings(() => memory('{"fov":80,"orbitFov":60,"sensitivity":2}'))).toEqual({ fov: 80, orbitFov: 60, sensitivity: 2, sound: true, ...UNTOUCHED });
  expect(loadSettings(() => memory('{"sound":"false"}')).sound).toBe(true);
  expect(loadSettings(() => memory('{"sound":null}')).sound).toBe(true);
});

test('quality survives a round trip, and an unknown one or settings saved before it existed run Auto', () => {
  const store = memory();
  saveSettings(() => store, { ...DEFAULT_SETTINGS, quality: 'low', fell: true });
  expect(loadSettings(() => store)).toEqual({ ...DEFAULT_SETTINGS, quality: 'low', fell: true });
  expect(loadSettings(() => memory('{"quality":"high"}'))).toEqual({ ...DEFAULT_SETTINGS, quality: 'high' });
  expect(loadSettings(() => memory('{"fov":80,"orbitFov":60,"sensitivity":2,"sound":false}'))).toEqual({ fov: 80, orbitFov: 60, sensitivity: 2, sound: false, ...UNTOUCHED });
  expect(loadSettings(() => memory('{"quality":"ultra","fell":"yes"}'))).toEqual(DEFAULT_SETTINGS);
});

test('reduced motion survives a round trip, and is off for settings saved before it existed or holding anything but true', () => {
  const store = memory();
  saveSettings(() => store, { ...DEFAULT_SETTINGS, reduceMotion: true });
  expect(loadSettings(() => store)).toEqual({ ...DEFAULT_SETTINGS, reduceMotion: true });
  expect(loadSettings(() => memory('{"sound":false}')).reduceMotion).toBe(false);
  expect(loadSettings(() => memory('{"reduceMotion":"true"}')).reduceMotion).toBe(false);
});

test('asking for the island on a phone survives a round trip, and is off for settings saved before it existed or holding anything but true', () => {
  const store = memory();
  saveSettings(() => store, { ...DEFAULT_SETTINGS, islandOnPhone: true });
  expect(loadSettings(() => store)).toEqual({ ...DEFAULT_SETTINGS, islandOnPhone: true });
  expect(loadSettings(() => memory('{"quality":"auto"}')).islandOnPhone).toBe(false);
  expect(loadSettings(() => memory('{"islandOnPhone":"true"}')).islandOnPhone).toBe(false);
});
