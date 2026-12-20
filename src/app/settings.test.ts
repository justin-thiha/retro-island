import { expect, test } from 'vitest';
import { DEFAULT_SETTINGS, loadSettings, saveSettings, SETTINGS_KEY } from './settings';

function memory(initial?: string) {
  const data = new Map<string, string>(initial === undefined ? [] : [[SETTINGS_KEY, initial]]);
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

test('defaults are 75 degrees first person, 55 orbit and sensitivity 1 when nothing is stored', () => {
  expect(loadSettings(() => memory())).toEqual({ fov: 75, orbitFov: 55, sensitivity: 1 });
});

test('settings round-trip through storage', () => {
  const store = memory();
  saveSettings(() => store, { fov: 92, orbitFov: 48, sensitivity: 1.6 });
  expect(loadSettings(() => store)).toEqual({ fov: 92, orbitFov: 48, sensitivity: 1.6 });
});

test('stored values outside the ranges are clamped to 60 to 100 and 0.2 to 3', () => {
  expect(loadSettings(() => memory('{"fov":30,"orbitFov":10,"sensitivity":9}'))).toEqual({ fov: 60, orbitFov: 40, sensitivity: 3 });
  expect(loadSettings(() => memory('{"fov":140,"orbitFov":140,"sensitivity":0}'))).toEqual({ fov: 100, orbitFov: 90, sensitivity: 0.2 });
});

test('a missing or malformed field falls back to its default alone', () => {
  expect(loadSettings(() => memory('{"fov":"wide","sensitivity":2}'))).toEqual({ fov: 75, orbitFov: 55, sensitivity: 2 });
  expect(loadSettings(() => memory('{"fov":80}'))).toEqual({ fov: 80, orbitFov: 55, sensitivity: 1 });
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
  expect(() => saveSettings(blocked, { fov: 90, orbitFov: 55, sensitivity: 2 })).not.toThrow();
});

test('settings saved before the orbit had its own field of view keep their first-person value', () => {
  expect(loadSettings(() => memory('{"fov":100,"sensitivity":1.4}'))).toEqual({ fov: 100, orbitFov: 55, sensitivity: 1.4 });
});
