import { movementEnabled, type InputState } from './inputMode';

export type Control = 'walk' | 'interact' | 'board' | 'view';

export const CONTROLS: readonly { readonly id: Control; readonly keys: string; readonly action: string }[] = [
  { id: 'walk', keys: 'WASD or arrows', action: 'walk' },
  { id: 'interact', keys: 'E', action: 'interact' },
  { id: 'board', keys: 'Tab', action: 'board' },
  { id: 'view', keys: 'V', action: 'switch view' },
];

/**
 * T41: lines shown only while the body is in a stack, whatever has been used before,
 * because nobody learns the wriggle until somebody picks them up.
 */
export const CARRY_CONTROLS: Readonly<Record<'carried' | 'carrying', readonly { readonly id: string; readonly keys: string; readonly action: string }[]>> = {
  carried: [{ id: 'wriggle', keys: 'Space ×5', action: 'wriggle free' }],
  carrying: [
    { id: 'throw-player', keys: 'Click', action: 'throw the top of your stack' },
    { id: 'set-down', keys: 'G', action: 'put them down' },
  ],
};

const WALK_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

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
  if (input.mode === 'typing' || input.mode === 'setup') return false;
  return control === 'board' || movementEnabled(input);
}

export const USED_CONTROLS_KEY = 'retro-island.controls-used';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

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
