export type InputMode = 'explore' | 'typing' | 'board' | 'setup' | 'help';

export type InputState =
  /** `touch` moves without a lock (T116). A mouse on the same device can still take one. */
  | { readonly mode: 'explore'; readonly locked: boolean; readonly touch?: true }
  | { readonly mode: 'typing'; readonly from: 'explore' | 'board' | 'setup' }
  | { readonly mode: 'board' }
  | { readonly mode: 'setup' }
  | { readonly mode: 'help'; readonly from: 'explore' | 'board' };

export type InputEvent =
  | { type: 'joined' }
  | { type: 'lockAcquired' }
  | { type: 'lockLost' }
  | { type: 'fieldFocused' }
  | { type: 'fieldBlurred' }
  | { type: 'boardOpened' }
  | { type: 'boardClosed' }
  | { type: 'setupOpened' }
  | { type: 'setupClosed' }
  | { type: 'helpOpened' }
  | { type: 'helpClosed' };

export const INITIAL_INPUT: InputState = { mode: 'explore', locked: false };

const UNLOCKED: InputState = INITIAL_INPUT;
const TOUCH: InputState = { mode: 'explore', locked: false, touch: true };
const LOCKED: InputState = { mode: 'explore', locked: true };
const BOARD: InputState = { mode: 'board' };
const SETUP: InputState = { mode: 'setup' };

// A lock that arrives outside explore is left for the adapter to release, so the
// state never claims a lock it should not hold. Leaving typing never relocks: the
// browser only grants pointer lock from a click.
export function nextInput(s: InputState, e: InputEvent): InputState {
  switch (e.type) {
    case 'joined':
      return UNLOCKED;
    case 'lockAcquired':
      return s.mode === 'explore' ? LOCKED : s;
    case 'lockLost':
      return s.mode === 'explore' ? UNLOCKED : s;
    case 'fieldFocused':
      // The help panel has no fields, so a field that takes focus behind it does not end it.
      if (s.mode === 'typing' || s.mode === 'help') return s;
      return { mode: 'typing', from: s.mode };
    case 'fieldBlurred':
      if (s.mode !== 'typing') return s;
      return s.from === 'board' ? BOARD : s.from === 'setup' ? SETUP : UNLOCKED;
    case 'boardOpened':
      // Setup and help are modal: nothing under them opens while they are up.
      return setupOpen(s) || s.mode === 'help' ? s : BOARD;
    case 'boardClosed':
      if (s.mode === 'board' || (s.mode === 'typing' && s.from === 'board')) return UNLOCKED;
      return s;
    case 'setupOpened':
      // From the open board too: setup replaces it.
      return setupOpen(s) ? s : SETUP;
    case 'setupClosed':
      // Setup's last button opens the island, so closing always lands in explore.
      return setupOpen(s) ? UNLOCKED : s;
    case 'helpOpened':
      return s.mode === 'explore' || s.mode === 'board' ? { mode: 'help', from: s.mode } : s;
    case 'helpClosed':
      if (s.mode !== 'help') return s;
      return s.from === 'board' ? BOARD : UNLOCKED;
  }
}

/** With no island to rest on (Board only), whatever would land in explore lands on the board. On a touch device it lands ready to move. */
export function restingInput(s: InputState, hasIsland: boolean, touch = false): InputState {
  if (s.mode !== 'explore') return s;
  if (!hasIsland) return BOARD;
  return touch && !s.locked ? TOUCH : s;
}

/** The facilitator's setup screen holds the keyboard, typing in its fields included. */
export function setupOpen(s: InputState): boolean {
  return s.mode === 'setup' || (s.mode === 'typing' && s.from === 'setup');
}

/** Typing in a board field keeps the board open around the field, and help keeps it open underneath. */
export function boardOpen(s: InputState): boolean {
  return s.mode === 'board' || ((s.mode === 'typing' || s.mode === 'help') && s.from === 'board');
}

export function movementEnabled(s: InputState): boolean {
  return s.mode === 'explore' && (s.locked || s.touch === true);
}

export function holdsPointerLock(s: InputState): boolean {
  return s.mode === 'explore';
}
