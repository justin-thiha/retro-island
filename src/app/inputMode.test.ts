import { describe, expect, test } from 'vitest';
import { boardOpen, holdsPointerLock, INITIAL_INPUT, movementEnabled, nextInput, restingInput, setupOpen, type InputEvent, type InputState } from './inputMode';

function run(...events: InputEvent['type'][]): InputState {
  return events.reduce<InputState>((s, type) => nextInput(s, { type } as InputEvent), INITIAL_INPUT);
}

describe('explore', () => {
  test('starts unlocked with movement off, and a lock turns movement on', () => {
    expect(INITIAL_INPUT).toEqual({ mode: 'explore', locked: false });
    expect(movementEnabled(INITIAL_INPUT)).toBe(false);
    expect(run('lockAcquired')).toEqual({ mode: 'explore', locked: true });
    expect(movementEnabled(run('lockAcquired'))).toBe(true);
  });

  test('losing the lock (the browser handles Escape) stops movement and stays in explore', () => {
    expect(run('lockAcquired', 'lockLost')).toEqual({ mode: 'explore', locked: false });
  });
});

describe('typing', () => {
  test('focusing a field from locked explore enters typing with movement off', () => {
    const s = run('lockAcquired', 'fieldFocused');
    expect(s).toEqual({ mode: 'typing', from: 'explore' });
    expect(movementEnabled(s)).toBe(false);
  });

  test('the lock dropping while typing does not leave typing', () => {
    expect(run('lockAcquired', 'fieldFocused', 'lockLost')).toEqual({ mode: 'typing', from: 'explore' });
  });

  test('a stray lock while typing is not adopted', () => {
    expect(run('fieldFocused', 'lockAcquired')).toEqual({ mode: 'typing', from: 'explore' });
  });

  test('blurring returns to explore unlocked, so only a click relocks', () => {
    const s = run('lockAcquired', 'fieldFocused', 'fieldBlurred');
    expect(s).toEqual({ mode: 'explore', locked: false });
    expect(movementEnabled(s)).toBe(false);
    expect(movementEnabled(nextInput(s, { type: 'lockAcquired' }))).toBe(true);
  });

  test('typing in a board field returns to the board on blur', () => {
    expect(run('boardOpened', 'fieldFocused')).toEqual({ mode: 'typing', from: 'board' });
    expect(run('boardOpened', 'fieldFocused', 'fieldBlurred')).toEqual({ mode: 'board' });
  });

  test('a second focus while typing keeps where typing came from', () => {
    expect(run('boardOpened', 'fieldFocused', 'fieldFocused')).toEqual({ mode: 'typing', from: 'board' });
  });
});

describe('board', () => {
  test('opening the board leaves explore and turns movement off', () => {
    const s = run('lockAcquired', 'boardOpened');
    expect(s).toEqual({ mode: 'board' });
    expect(movementEnabled(s)).toBe(false);
  });

  test('closing the board returns to explore unlocked', () => {
    expect(run('boardOpened', 'boardClosed')).toEqual({ mode: 'explore', locked: false });
  });

  test('closing the board while typing in one of its fields still returns to explore', () => {
    expect(run('boardOpened', 'fieldFocused', 'boardClosed')).toEqual({ mode: 'explore', locked: false });
  });

  test('a lock arriving while the board is open is not adopted', () => {
    expect(run('boardOpened', 'lockAcquired')).toEqual({ mode: 'board' });
  });

  test('closing a board that is not open changes nothing', () => {
    expect(run('lockAcquired', 'boardClosed')).toEqual({ mode: 'explore', locked: true });
    expect(run('fieldFocused', 'boardClosed')).toEqual({ mode: 'typing', from: 'explore' });
  });
});

test('movement is on only with the pointer locked or by touch', () => {
  const all: InputState[] = [
    { mode: 'explore', locked: true },
    { mode: 'explore', locked: false },
    { mode: 'explore', locked: false, touch: true },
    { mode: 'typing', from: 'explore' },
    { mode: 'typing', from: 'board' },
    { mode: 'board' },
  ];
  expect(all.filter(movementEnabled)).toEqual([
    { mode: 'explore', locked: true },
    { mode: 'explore', locked: false, touch: true },
  ]);
});

test('the board counts as open while one of its fields has focus', () => {
  expect(boardOpen(run('boardOpened'))).toBe(true);
  expect(boardOpen(run('boardOpened', 'fieldFocused'))).toBe(true);
  expect(boardOpen(run('fieldFocused'))).toBe(false);
  expect(boardOpen(run('boardOpened', 'boardClosed'))).toBe(false);
});

describe('setup', () => {
  test('opening setup from locked explore stops movement and gives up the pointer lock', () => {
    const s = run('lockAcquired', 'setupOpened');
    expect(s).toEqual({ mode: 'setup' });
    expect(setupOpen(s)).toBe(true);
    expect(movementEnabled(s)).toBe(false);
    expect(holdsPointerLock(s)).toBe(false);
  });

  test('a lock arriving under setup is not adopted', () => {
    expect(run('setupOpened', 'lockAcquired')).toEqual({ mode: 'setup' });
  });

  test('opening setup from the open board replaces the board', () => {
    const s = run('boardOpened', 'setupOpened');
    expect(s).toEqual({ mode: 'setup' });
    expect(boardOpen(s)).toBe(false);
  });

  test('the board cannot open under setup, typing in its fields or not', () => {
    expect(run('setupOpened', 'boardOpened')).toEqual({ mode: 'setup' });
    expect(run('setupOpened', 'fieldFocused', 'boardOpened')).toEqual({ mode: 'typing', from: 'setup' });
  });

  test('typing in a setup field returns to setup on blur', () => {
    expect(setupOpen(run('setupOpened', 'fieldFocused'))).toBe(true);
    expect(run('setupOpened', 'fieldFocused', 'fieldBlurred')).toEqual({ mode: 'setup' });
  });

  test('closing setup, from a field or not, returns to explore unlocked', () => {
    expect(run('boardOpened', 'setupOpened', 'setupClosed')).toEqual(INITIAL_INPUT);
    expect(run('setupOpened', 'fieldFocused', 'setupClosed')).toEqual(INITIAL_INPUT);
  });

  test('closing setup when it is not open changes nothing', () => {
    expect(run('boardOpened', 'setupClosed')).toEqual({ mode: 'board' });
  });
});

describe('help', () => {
  test('opens over the island and gives the mouse back, then returns to an unlocked island', () => {
    const s = run('lockAcquired', 'helpOpened');
    expect(s).toEqual({ mode: 'help', from: 'explore' });
    expect(movementEnabled(s)).toBe(false);
    expect(holdsPointerLock(s)).toBe(false);
    expect(boardOpen(s)).toBe(false);
    expect(run('lockAcquired', 'helpOpened', 'lockLost', 'helpClosed')).toEqual({ mode: 'explore', locked: false });
  });

  test('keeps the board open under it and returns there', () => {
    expect(boardOpen(run('boardOpened', 'helpOpened'))).toBe(true);
    expect(run('boardOpened', 'helpOpened', 'helpClosed')).toEqual({ mode: 'board' });
  });

  test('does not open while typing or in setup, and closing it when shut changes nothing', () => {
    expect(run('fieldFocused', 'helpOpened')).toEqual({ mode: 'typing', from: 'explore' });
    expect(run('setupOpened', 'helpOpened')).toEqual({ mode: 'setup' });
    expect(run('boardOpened', 'helpClosed')).toEqual({ mode: 'board' });
  });

  test('is modal: nothing opens under it, and setup replaces it', () => {
    expect(run('helpOpened', 'boardOpened')).toEqual({ mode: 'help', from: 'explore' });
    expect(run('helpOpened', 'fieldFocused')).toEqual({ mode: 'help', from: 'explore' });
    expect(run('helpOpened', 'lockAcquired')).toEqual({ mode: 'help', from: 'explore' });
    expect(run('helpOpened', 'setupOpened')).toEqual({ mode: 'setup' });
  });
});

describe('with no island (Board only)', () => {
  const settle = (s: InputState, ...events: InputEvent['type'][]) => events.reduce<InputState>((at, type) => restingInput(nextInput(at, { type } as InputEvent), false), restingInput(s, false));

  test('the start, the board closing, setup closing and a field left behind all rest on the board', () => {
    expect(settle(INITIAL_INPUT)).toEqual({ mode: 'board' });
    expect(settle({ mode: 'board' }, 'boardClosed')).toEqual({ mode: 'board' });
    expect(settle(INITIAL_INPUT, 'setupOpened', 'fieldFocused', 'setupClosed')).toEqual({ mode: 'board' });
    expect(settle({ mode: 'typing', from: 'explore' }, 'fieldBlurred')).toEqual({ mode: 'board' });
  });

  test('help opens over the board and closes back to it', () => {
    expect(settle(INITIAL_INPUT, 'helpOpened')).toEqual({ mode: 'help', from: 'board' });
    expect(settle(INITIAL_INPUT, 'helpOpened', 'helpClosed')).toEqual({ mode: 'board' });
  });

  test('with an island every state stands as it is', () => {
    expect(restingInput(INITIAL_INPUT, true)).toBe(INITIAL_INPUT);
  });
});

describe('by touch', () => {
  const READY: InputState = { mode: 'explore', locked: false, touch: true };
  const settle = (...events: InputEvent['type'][]) => events.reduce<InputState>((at, type) => restingInput(nextInput(at, { type } as InputEvent), true, true), restingInput(INITIAL_INPUT, true, true));

  test('the island is ready to walk at once, with no lock', () => {
    expect(settle()).toEqual(READY);
    expect(settle('joined')).toEqual(READY);
    expect(settle('lockLost')).toEqual(READY);
  });

  test('typing and the board stop movement as they do with a mouse, and closing them gives it back', () => {
    expect(movementEnabled(settle('fieldFocused'))).toBe(false);
    expect(settle('fieldFocused', 'fieldBlurred')).toEqual(READY);
    expect(settle('boardOpened')).toEqual({ mode: 'board' });
    expect(settle('boardOpened', 'fieldFocused')).toEqual({ mode: 'typing', from: 'board' });
    expect(settle('boardOpened', 'boardClosed')).toEqual(READY);
    expect(settle('helpOpened', 'helpClosed')).toEqual(READY);
  });

  test('a mouse on the same device can still lock the pointer, and letting go leaves touch working', () => {
    expect(settle('lockAcquired')).toEqual({ mode: 'explore', locked: true });
    expect(settle('lockAcquired', 'lockLost')).toEqual(READY);
  });

  test('with no island it rests on the board', () => {
    expect(restingInput(READY, false, true)).toEqual({ mode: 'board' });
  });
});
