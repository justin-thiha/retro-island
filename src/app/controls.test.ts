import { describe, expect, test } from 'vitest';
import { touch } from '../../art/phone/phone.json';
import { DEFAULT_EXTRAS, EXTRAS, type Extra, type Extras } from '../toys/extras';
import { ALL_CONTROLS, type ControlLine, CARRY_CONTROLS, CONTROLS, controlFor, countsAsUse, HELD_CONTROLS, helpLines, helpWords, loadUsed, pickUpLine, resetHints, saveUsed, stopsFollowing, USED_CONTROLS_KEY } from './controls';
import type { InputState } from './inputMode';

function memory(initial?: string) {
  const data = new Map<string, string>(initial === undefined ? [] : [[USED_CONTROLS_KEY, initial]]);
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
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
  expect(() => resetHints(blocked)).not.toThrow();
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
  expect(countsAsUse('board', { mode: 'help', from: 'board' })).toBe(false);
  expect(countsAsUse('board', unlocked)).toBe(true);
});

test('a stack adds its own lines: the wriggle when carried, throw and put down when carrying', () => {
  expect(CARRY_CONTROLS.carried.map((c) => c.id)).toEqual(['wriggle']);
  expect(CARRY_CONTROLS.carrying.map((c) => c.id)).toEqual(['throw-player', 'set-down']);
});

test('the pick-up line names the key and the thing', () => {
  expect(pickUpLine({ at: 'aim', kind: 'ball' })).toBe('G: pick up the beach ball');
  expect(pickUpLine({ at: 'aim', kind: 'plane' })).toBe('G: pick up a paper plane');
  expect(pickUpLine({ at: 'aim', kind: 'card' })).toBe('G: pick up this card');
  expect(pickUpLine({ at: 'aim', kind: 'player', name: 'Ben' })).toBe('G: pick up Ben');
});

test('full hands add a throw line and a G line, which names the crystal there', () => {
  const said = (at: keyof typeof HELD_CONTROLS) => HELD_CONTROLS[at].map((c) => `${c.keys}: ${c.action}`);
  expect(said('anywhere')).toEqual(['Click: throw', 'G: put down']);
  expect(said('crystal')).toEqual(['Click: throw', 'G: put this card on the crystal']);
});

describe('stopsFollowing', () => {
  const locked: InputState = { mode: 'explore', locked: true };
  const free: InputState = { mode: 'explore', locked: false };

  test.each(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyV', 'Escape'])('%s stops it on the island, pointer locked or not', (code) => {
    expect(stopsFollowing(code, locked)).toBe(true);
    expect(stopsFollowing(code, free)).toBe(true);
  });

  test('Space stops it only where it jumps, not where it presses a focused button', () => {
    expect(stopsFollowing('Space', locked)).toBe(true);
    expect(stopsFollowing('Space', free)).toBe(false);
  });

  test('on the open board only Escape stops it', () => {
    expect(stopsFollowing('Escape', { mode: 'board' })).toBe(true);
    expect(stopsFollowing('ArrowDown', { mode: 'board' })).toBe(false);
  });

  test('typing never stops it, nor do other keys', () => {
    expect(stopsFollowing('KeyW', { mode: 'typing', from: 'board' })).toBe(false);
    expect(stopsFollowing('Escape', { mode: 'typing', from: 'board' })).toBe(false);
    expect(stopsFollowing('Tab', locked)).toBe(false);
  });

  test('reading the help keeps following', () => {
    expect(stopsFollowing('ArrowDown', { mode: 'help', from: 'explore' })).toBe(false);
    expect(stopsFollowing('Escape', { mode: 'help', from: 'explore' })).toBe(false);
  });
});

test('resetting the hints forgets every used control', () => {
  const store = memory();
  saveUsed(() => store, new Set(['walk', 'help']));
  resetHints(() => store);
  expect(store.getItem(USED_CONTROLS_KEY)).toBeNull();
  expect(loadUsed(() => store).size).toBe(0);
});

describe('the help', () => {
  const only = (...on: Extra[]): Extras => Object.fromEntries(EXTRAS.map((x) => [x, on.includes(x)])) as unknown as Extras;
  const ALL_ON = only(...EXTRAS);
  const ids = (extras: Extras | null) => helpLines(extras).map((l) => l.id);
  const grab = (extras: Extras) => helpLines(extras).find((l) => l.id === 'grab')?.action;

  // Every key a handler in src/ acts on. Bind a new one and it goes here and in ALL_CONTROLS.
  test.each([
    ['W A S D and the arrows', 'WASD or arrows'],
    ['Shift', 'Shift'],
    ['Space', 'Space'],
    ['Space while carried', 'Space ×5'],
    ['E', 'E'],
    ['Q', 'Q'],
    ['G', 'G'],
    ['R', 'R'],
    ['V', 'V'],
    ['1 to 5', '1 to 5'],
    ['Tab', 'Tab'],
    ['Enter', 'Enter'],
    ['Escape', 'Esc'],
    ['Enter on a clustering card', 'Enter on a card'],
    ['1 to 9 with a card held', '1 to 9'],
    ['N with a card held', 'N'],
    ['B with a card held', 'B'],
    ['?', '?'],
  ])('%s has exactly one line', (_, keys) => {
    expect(helpLines(ALL_ON).filter((l) => l.keys === keys)).toHaveLength(1);
  });

  test('every id is its own, and no line shows an unfilled placeholder or an em-dash', () => {
    expect(new Set(ALL_CONTROLS.map((c) => c.id)).size).toBe(ALL_CONTROLS.length);
    for (const l of helpLines(ALL_ON)) expect(l.action).not.toMatch(/[{}\u2014]/);
  });

  test('the raise hand line goes with its extra', () => {
    expect(ids(DEFAULT_EXTRAS)).toContain('hand');
    expect(ids({ ...DEFAULT_EXTRAS, raiseHand: false })).not.toContain('hand');
  });

  test('both reaction lines go with their extra', () => {
    expect(ids(DEFAULT_EXTRAS)).toEqual(expect.arrayContaining(['react', 'react-board']));
    const off = ids({ ...DEFAULT_EXTRAS, emotes: false });
    expect(off).not.toContain('react');
    expect(off).not.toContain('react-board');
  });

  test('G names what the switched-on extras let you carry, and goes when none does', () => {
    expect(grab(DEFAULT_EXTRAS)).toBe('grab a card, the beach ball or a paper plane you aim at, or put down what you carry');
    expect(grab(only('grab'))).toBe('grab a card you aim at, or put down what you carry');
    expect(grab(only('grab', 'throwPlayers'))).toBe('grab a card or a teammate you aim at, or put down what you carry');
    expect(ids(only('raiseHand'))).not.toContain('grab');
    expect(ids(only('raiseHand'))).not.toContain('throw');
  });

  test('the wriggle shows only while players can be thrown', () => {
    expect(ids(DEFAULT_EXTRAS)).not.toContain('wriggle');
    expect(ids(ALL_ON)).toContain('wriggle');
  });

  test('a room server without extras lists only what works without them', () => {
    expect(ids(null)).toEqual(ids(only()));
    expect(ids(null)).toContain('board');
  });

  test('the hint offers the help', () => {
    expect(CONTROLS.map((c) => c.id)).toEqual(['walk', 'interact', 'board', 'view', 'help']);
  });
});

describe('by touch', () => {
  const all: readonly ControlLine[] = ALL_CONTROLS;

  test('every control names what a touch player does for it', () => {
    expect(all.filter((c) => !c.touch?.trim()).map((c) => c.id)).toEqual([]);
  });

  test('a control is drawn or has a gesture in the chosen layout, which words the gesture', () => {
    // T68 came after the layout was picked. On the island its wheel needs a key; by touch a reaction goes through the board.
    const later = ['react', 'react-board'];
    const gestures: Readonly<Record<string, string>> = touch.gestures;
    for (const { id, touch: how } of all.filter((c) => !later.includes(c.id))) {
      if (id in gestures) expect(how).toBe(gestures[id]);
      else {
        expect(touch.portrait).toHaveProperty(id);
        expect(touch.landscape).toHaveProperty(id);
      }
    }
  });

  test('the help says keys with a keyboard and touch without one, and by touch names no key', () => {
    const lines = helpLines({ ...DEFAULT_EXTRAS, throwPlayers: true });
    for (const line of lines) {
      expect(helpWords(line, false)).toEqual({ how: line.keys, action: line.action });
      expect(helpWords(line, true).how).toBe(line.touch);
      expect(helpWords(line, true).action).not.toMatch(/\b(Esc|Shift|Enter|Tab|WASD|mouse)\b/);
    }
  });

  test('the pick-up line drops its key', () => {
    expect(pickUpLine({ at: 'aim', kind: 'ball' }, true)).toBe('Pick up the beach ball');
  });
});
