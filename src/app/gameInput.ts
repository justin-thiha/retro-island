// What touch feeds the island (T116). The keys' own handlers listen here too, so a button does exactly what its key does.
import { STILL_STICK, type Stick } from './touch';

export type Act =
  | { readonly type: 'interact' | 'grab' | 'throw' | 'jump' }
  /** In the units of a mouse's `movementX` and `movementY`. */
  | { readonly type: 'look'; readonly dx: number; readonly dy: number }
  /** The orbit camera's distance, times this. */
  | { readonly type: 'zoom'; readonly ratio: number };

const listeners = new Set<(act: Act) => void>();

export function onAct(listener: (act: Act) => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function act(a: Act): void {
  for (const listener of listeners) listener(a);
}

let stick = STILL_STICK;
let jumpHeld = false;
let jumpTapped = false;

export const heldStick = (): Stick => stick;
export function holdStick(next: Stick): void {
  stick = next;
}

export function holdJump(down: boolean): void {
  jumpHeld = down;
  if (down) jumpTapped = true;
}

/** Read once a frame. A tap shorter than a frame still jumps. */
export function takeJump(): boolean {
  const jump = jumpHeld || jumpTapped;
  jumpTapped = false;
  return jump;
}

/** Lets go of everything, as when the island stops taking input. */
export function releaseTouch(): void {
  stick = STILL_STICK;
  jumpHeld = false;
  jumpTapped = false;
}
