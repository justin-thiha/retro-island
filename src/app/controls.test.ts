import { expect, test } from 'vitest';
import { CARRY_CONTROLS, controlFor, countsAsUse, loadUsed, saveUsed, USED_CONTROLS_KEY } from './controls';

function memory(initial?: string) {
  const data = new Map<string, string>(initial === undefined ? [] : [[USED_CONTROLS_KEY, initial]]);
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

test('used controls round-trip through storage', () => {
  const store = memory();
  saveUsed(() => store, new Set(['walk', 'board']));
  expect([...loadUsed(() => store)].sort()).toEqual(['board', 'walk']);
});

test('unknown entries and malformed JSON are ignored', () => {
  expect([...loadUsed(() => memory('["walk","fly",3]'))]).toEqual(['walk']);
  expect([...loadUsed(() => memory('["view"]'))]).toEqual(['view']);
  expect(loadUsed(() => memory('{not json')).size).toBe(0);
  expect(loadUsed(() => memory('{"walk":true}')).size).toBe(0);
});

test('blocked storage still yields an empty set and saving does not throw', () => {
  const blocked = () => {
    throw new Error('SecurityError');
  };
  expect(loadUsed(blocked).size).toBe(0);
  expect(() => saveUsed(blocked, new Set(['walk']))).not.toThrow();
});

test('keys map to the control they teach', () => {
  expect(controlFor('ArrowLeft')).toBe('walk');
  expect(controlFor('KeyD')).toBe('walk');
  expect(controlFor('KeyE')).toBe('interact');
  expect(controlFor('Tab')).toBe('board');
  expect(controlFor('KeyV')).toBe('view');
  expect(controlFor('Space')).toBeUndefined();
});

test('keys typed into a field never count, and world keys count only while locked', () => {
  const locked = { mode: 'explore', locked: true } as const;
  const unlocked = { mode: 'explore', locked: false } as const;
  const typing = { mode: 'typing', from: 'explore' } as const;
  expect(countsAsUse('walk', locked)).toBe(true);
  expect(countsAsUse('view', locked)).toBe(true);
  expect(countsAsUse('walk', unlocked)).toBe(false);
  expect(countsAsUse('walk', typing)).toBe(false);
  expect(countsAsUse('board', typing)).toBe(false);
  expect(countsAsUse('board', { mode: 'board' })).toBe(true);
  expect(countsAsUse('board', { mode: 'setup' })).toBe(false);
  expect(countsAsUse('board', unlocked)).toBe(true);
});

test('a stack adds its own lines: the wriggle when carried, throw and put down when carrying', () => {
  expect(CARRY_CONTROLS.carried.map((c) => c.id)).toEqual(['wriggle']);
  expect(CARRY_CONTROLS.carrying.map((c) => c.id)).toEqual(['throw-player', 'set-down']);
});
