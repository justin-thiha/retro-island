import type { Extra, Extras } from '../toys/extras';
import type { GrabHint } from './clientStore';
import { movementEnabled, type InputState } from './inputMode';

/** One control, as the help panel says it: `keys` with a keyboard, `touch` without one. Every key the game binds has one of these. */
export interface ControlLine {
  readonly id: string;
  readonly keys: string;
  /** `{things}` stands for what the switched-on extras let you carry. */
  readonly action: string;
  readonly group: ControlGroup;
  /** What a touch player does for it. Required, so a new control cannot leave phones out (D24). */
  readonly touch: string;
  /** The action where `action` names a key or is not what touch does. */
  readonly touchAction?: string;
  /** Shown while any of these extras is on. */
  readonly extras?: readonly Extra[];
}
export type ControlGroup = 'move' | 'view' | 'retro' | 'cluster' | 'toys';

/** The single source of the game's keys: the help panel lists all of it, and the hint takes its keys from it. */
export const ALL_CONTROLS = [
  { id: 'capture', keys: 'Click', action: 'take the mouse, so you can move and look around', group: 'move', touch: 'nothing: touch never takes the mouse', touchAction: 'you can move and look around straight away' },
  { id: 'walk', keys: 'WASD or arrows', action: 'walk', group: 'move', touch: 'the joystick' },
  { id: 'run', keys: 'Shift', action: 'run', group: 'move', touch: 'push the joystick to its edge' },
  { id: 'jump', keys: 'Space', action: 'jump', group: 'move', touch: 'the jump button' },
  { id: 'escape', keys: 'Esc', action: 'let go of the mouse, close the board or this help, or stop following', group: 'move', touch: 'the close button on the board or this help; walking stops following', touchAction: 'close the board or this help, or stop following' },
  { id: 'look', keys: 'Mouse', action: 'look around', group: 'view', touch: 'drag anywhere outside the controls' },
  { id: 'view', keys: 'V', action: 'switch between first and third person', group: 'view', touch: 'the camera button' },
  { id: 'zoom', keys: 'Wheel', action: 'zoom the camera in third person', group: 'view', touch: 'pinch outside the controls, in third person', touchAction: 'zoom the camera' },
  { id: 'follow', keys: 'Follow button', action: "let your camera trail the facilitator, from the board or, with the mouse free, the facilitator's name tag", group: 'view', touch: "the Follow button on the board, or tap the facilitator's name tag", touchAction: 'let your camera trail the facilitator' },
  { id: 'help', keys: '?', action: 'open or close this help', group: 'view', touch: 'the ? button', touchAction: 'open this help' },
  { id: 'board', keys: 'Tab', action: 'open board mode, the whole retro as a flat page', group: 'retro', touch: 'the board button' },
  { id: 'interact', keys: 'E', action: 'open the board at the stop you stand on, or drop a pebble on the theme you aim at while voting is open', group: 'retro', touch: 'the button that names the stop or the theme' },
  { id: 'take-pebble', keys: 'Q', action: 'take back a pebble from the theme you aim at while voting is open', group: 'retro', touch: 'the pebble button beside jump' },
  { id: 'add-card', keys: 'Enter', action: 'add the card or plant the action you are writing (Shift and Enter starts a new line in a card)', group: 'retro', touch: 'the button beside the text on the board', touchAction: 'add the card or plant the action you are writing' },
  { id: 'confidence', keys: '1 to 5', action: 'at an action flag on the summit, say how sure you are of it', group: 'retro', touch: 'the number buttons' },
  { id: 'rating', keys: 'Stand on a stone', action: 'on the summit, rate the retro from 1 to 5', group: 'retro', touch: 'stand on a stone' },
  { id: 'hand', keys: 'Raise hand button', action: 'join the speaking queue, on the board while a topic is discussed', group: 'retro', touch: 'the Raise hand button on the board', touchAction: 'join the speaking queue while a topic is discussed', extras: ['raiseHand'] },
  { id: 'react', keys: 'R', action: 'hold it on the island, move the mouse to a reaction and let go, or press its number, to show it over your head', group: 'retro', touch: 'the React button on the board', touchAction: 'react there, without your name. Showing a reaction over your head needs a keyboard', extras: ['emotes'] },
  { id: 'react-board', keys: 'React button', action: 'on the board, add a reaction to the running topic or the card on the crystal, without your name', group: 'retro', touch: 'the React button on the board', touchAction: 'add a reaction to the running topic or the card on the crystal, without your name', extras: ['emotes'] },
  { id: 'pick-card', keys: 'Enter on a card', action: 'pick it up (Esc puts it down)', group: 'cluster', touch: 'tap the card on the board', touchAction: 'pick it up' },
  { id: 'place-theme', keys: '1 to 9', action: 'put the card you hold in that theme', group: 'cluster', touch: 'tap the theme on the board' },
  { id: 'place-new', keys: 'N', action: 'give the card you hold a theme of its own', group: 'cluster', touch: 'the new theme button on the board' },
  { id: 'place-beach', keys: 'B', action: 'put the card you hold back on the beach, in no theme', group: 'cluster', touch: 'the beach button on the board' },
  { id: 'grab', keys: 'G', action: 'grab {things} you aim at, or put down what you carry', group: 'toys', touch: 'the hand button', extras: ['grab', 'throwables', 'throwPlayers'] },
  { id: 'place-card', keys: 'G at the crystal', action: 'put the card you carry on the crystal', group: 'toys', touch: 'grab, at the crystal', extras: ['grab'] },
  { id: 'throw', keys: 'Click', action: 'throw what you carry', group: 'toys', touch: 'the throw button', extras: ['grab', 'throwables', 'throwPlayers'] },
  { id: 'wriggle', keys: 'Space ×5', action: 'wriggle free when a teammate carries you', group: 'toys', touch: 'tap jump five times', extras: ['throwPlayers'] },
] as const satisfies readonly ControlLine[];
type ControlId = (typeof ALL_CONTROLS)[number]['id'];

const THINGS: Partial<Record<Extra, string>> = { grab: 'a card', throwables: 'the beach ball, a paper plane', throwPlayers: 'a teammate' };

/** What the help lists in this room. Null extras come from a room server without them, where none of them works. */
export function helpLines(extras: Extras | null): readonly ControlLine[] {
  const on = (extra: Extra) => extras?.[extra] ?? false;
  return ALL_CONTROLS.flatMap((line: ControlLine) => {
    if (line.extras === undefined) return [line];
    const live = line.extras.filter(on);
    if (live.length === 0) return [];
    const things = live.flatMap((x) => THINGS[x] ?? []).join(', ').replace(/, ([^,]*)$/, ' or $1');
    return [{ ...line, action: line.action.replace('{things}', things) }];
  });
}

/** The help's line for this device: what to press or do, then what it does. */
export function helpWords(line: ControlLine, touch: boolean): { readonly how: string; readonly action: string } {
  return touch ? { how: line.touch, action: line.touchAction ?? line.action } : { how: line.keys, action: line.action };
}

export type HintLine = Pick<ControlLine, 'id' | 'keys' | 'action'>;
/** The hint has room for a word or two, so it says the action its own way and shares only the keys. */
const keysOf = (id: ControlId): string => ALL_CONTROLS.find((c) => c.id === id)!.keys;

export type Control = Extract<ControlId, 'walk' | 'interact' | 'board' | 'view' | 'help'>;

export const CONTROLS: readonly (HintLine & { readonly id: Control })[] = [
  { id: 'walk', keys: keysOf('walk'), action: 'walk' },
  { id: 'interact', keys: keysOf('interact'), action: 'interact' },
  { id: 'board', keys: keysOf('board'), action: 'board' },
  { id: 'view', keys: keysOf('view'), action: 'switch view' },
  { id: 'help', keys: keysOf('help'), action: 'help' },
];

/**
 * T41: lines shown only while the body is in a stack, whatever has been used before,
 * because nobody learns the wriggle until somebody picks them up.
 */
export const CARRY_CONTROLS: Readonly<Record<'carried' | 'carrying', readonly HintLine[]>> = {
  carried: [{ id: 'wriggle', keys: keysOf('wriggle'), action: 'wriggle free' }],
  carrying: [
    { id: 'throw-player', keys: keysOf('throw'), action: 'throw the top of your stack' },
    { id: 'set-down', keys: keysOf('grab'), action: 'put them down' },
  ],
};

/** T120: lines shown while the hands hold a card, the ball or a plane, whatever has been used before. */
export const HELD_CONTROLS: Readonly<Record<'anywhere' | 'crystal', readonly HintLine[]>> = {
  anywhere: [
    { id: 'throw-held', keys: keysOf('throw'), action: 'throw' },
    { id: 'put-down', keys: keysOf('grab'), action: 'put down' },
  ],
  crystal: [
    { id: 'throw-held', keys: keysOf('throw'), action: 'throw' },
    { id: 'put-on-crystal', keys: keysOf('grab'), action: 'put this card on the crystal' },
  ],
};

const PICK_UP = { ball: 'the beach ball', plane: 'a paper plane', card: 'this card' } as const;

/** T120: the line for what G, or by touch the grab button, would pick up. */
export function pickUpLine(hint: Extract<GrabHint, { at: 'aim' }>, touch = false): string {
  return `${touch ? 'Pick' : `${keysOf('grab')}: pick`} up ${hint.kind === 'player' ? hint.name : PICK_UP[hint.kind]}`;
}

const WALK_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

/** The hint line a key teaches. The help line is not here: opening the panel marks it used, by key or by button. */
export function controlFor(code: string): Control | undefined {
  if (WALK_CODES.has(code)) return 'walk';
  if (code === 'KeyE') return 'interact';
  if (code === 'Tab') return 'board';
  if (code === 'KeyV') return 'view';
  return undefined;
}

// A key only teaches its control when it would act: keys typed into a field never
// count, and the world keys count only while the pointer is locked.
export function countsAsUse(control: Control, input: InputState): boolean {
  if (input.mode === 'typing' || input.mode === 'setup' || input.mode === 'help') return false;
  return control === 'board' || movementEnabled(input);
}

/**
 * T86: whether a key ends following the facilitator. Walk keys count before the pointer is locked
 * too, because clicking Follow leaves it free. On the open board they scroll or pick, so only
 * Escape counts there, and a key typed into a field never does. An Escape in a board field closes
 * the board first, so it counts.
 */
export function stopsFollowing(code: string, input: InputState): boolean {
  if (input.mode === 'typing' || input.mode === 'setup' || input.mode === 'help') return false;
  if (code === 'Escape') return true;
  if (input.mode === 'board') return false;
  const control = controlFor(code);
  return control === 'walk' || control === 'view' || (code === 'Space' && movementEnabled(input));
}

export const USED_CONTROLS_KEY = 'retro-island.controls-used';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function loadUsed(store: () => Store): ReadonlySet<Control> {
  try {
    const parsed: unknown = JSON.parse(store().getItem(USED_CONTROLS_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return new Set();
    return new Set(CONTROLS.map((c) => c.id).filter((id) => parsed.includes(id)));
  } catch {
    return new Set();
  }
}

export function saveUsed(store: () => Store, used: ReadonlySet<Control>): void {
  try {
    store().setItem(USED_CONTROLS_KEY, JSON.stringify([...used]));
  } catch {
    // Blocked storage only means the hint shows again next visit.
  }
}

/** Every hint line comes back, now (clientStore showHints) and on later visits. */
export function resetHints(store: () => Store): void {
  try {
    store().removeItem(USED_CONTROLS_KEY);
  } catch {
    // Blocked storage never remembered them.
  }
}
