export type InputMode = 'explore' | 'typing' | 'board' | 'setup';

export type InputState =
  | { readonly mode: 'explore'; readonly locked: boolean }
  | { readonly mode: 'typing'; readonly from: 'explore' | 'board' | 'setup' }
  | { readonly mode: 'board' }
  | { readonly mode: 'setup' };

export type InputEvent =
  | { type: 'lockAcquired' }
  | { type: 'lockLost' }
  | { type: 'fieldFocused' }
  | { type: 'fieldBlurred' }
  | { type: 'boardOpened' }
  | { type: 'boardClosed' }
  | { type: 'setupOpened' }
  | { type: 'setupClosed' };

export const INITIAL_INPUT: InputState = { mode: 'explore', locked: false };

const UNLOCKED: InputState = INITIAL_INPUT;
const LOCKED: InputState = { mode: 'explore', locked: true };
const BOARD: InputState = { mode: 'board' };
const SETUP: InputState = { mode: 'setup' };

// A lock that arrives outside explore is left for the adapter to release, so the
// state never claims a lock it should not hold. Leaving typing never relocks: the
// browser only grants pointer lock from a click.
export function nextInput(s: InputState, e: InputEvent): InputState {
  switch (e.type) {
    case 'lockAcquired':
      return s.mode === 'explore' ? LOCKED : s;
    case 'lockLost':
      return s.mode === 'explore' ? UNLOCKED : s;
    case 'fieldFocused':
      if (s.mode === 'typing') return s;
      return { mode: 'typing', from: s.mode };
    case 'fieldBlurred':
      if (s.mode !== 'typing') return s;
      return s.from === 'board' ? BOARD : s.from === 'setup' ? SETUP : UNLOCKED;
    case 'boardOpened':
      // Setup is modal: nothing under it opens while it is up.
      return setupOpen(s) ? s : BOARD;
    case 'boardClosed':
      if (s.mode === 'board' || (s.mode === 'typing' && s.from === 'board')) return UNLOCKED;
      return s;
    case 'setupOpened':
      // From the open board too: setup replaces it.
      return setupOpen(s) ? s : SETUP;
    case 'setupClosed':
      // Setup's last button opens the island, so closing always lands in explore.
      return setupOpen(s) ? UNLOCKED : s;
  }
}

/** The facilitator's setup screen holds the keyboard, typing in its fields included. */
export function setupOpen(s: InputState): boolean {
  return s.mode === 'setup' || (s.mode === 'typing' && s.from === 'setup');
}

/** Typing in a board field keeps the board open around the field. */
export function boardOpen(s: InputState): boolean {
  return s.mode === 'board' || (s.mode === 'typing' && s.from === 'board');
}

export function movementEnabled(s: InputState): boolean {
  return s.mode === 'explore' && s.locked;
}

export function holdsPointerLock(s: InputState): boolean {
  return s.mode === 'explore';
}
