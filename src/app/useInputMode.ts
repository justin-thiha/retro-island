import { useEffect } from 'react';
import { useClientStore } from './clientStore';
import { boardOpen, holdsPointerLock, type InputEvent } from './inputMode';

declare global {
  interface Window {
    __input?: () => ReturnType<typeof useClientStore.getState>['input'];
  }
}

const TEXT_INPUT_TYPES = new Set(['text', 'search', 'email', 'url', 'tel', 'password', 'number']);

export function isTextField(el: EventTarget | null): el is HTMLElement {
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement) return TEXT_INPUT_TYPES.has(el.type);
  return el instanceof HTMLElement && el.isContentEditable;
}

// The only place DOM events become input mode events. The browser drops pointer lock
// on its own when the player presses Escape, so pointerlockchange, not a key handler,
// is what takes explore out of the locked state.
// With no canvas, in Board only or while the island downloads, the fields still type.
export function useInputMode(canvas: HTMLCanvasElement | null) {
  useEffect(() => {
    const store = useClientStore;

    const reconcile = () => {
      if (document.pointerLockElement && !holdsPointerLock(store.getState().input)) document.exitPointerLock();
    };
    const dispatch = (event: InputEvent) => {
      store.getState().dispatchInput(event);
      reconcile();
    };

    const onLockChange = () => dispatch({ type: canvas && document.pointerLockElement === canvas ? 'lockAcquired' : 'lockLost' });
    const onLockError = () => dispatch({ type: 'lockLost' });
    const onFocusIn = (e: FocusEvent) => {
      if (isTextField(e.target)) dispatch({ type: 'fieldFocused' });
    };
    const onFocusOut = (e: FocusEvent) => {
      if (isTextField(e.target) && !isTextField(e.relatedTarget)) dispatch({ type: 'fieldBlurred' });
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const { input } = store.getState();
      // The open board closes on this Escape itself, field or not.
      if (e.code !== 'Escape' || e.isComposing || input.mode !== 'typing' || boardOpen(input)) return;
      if (!isTextField(document.activeElement)) return;
      // This Escape only leaves the field.
      e.stopPropagation();
      document.activeElement.blur();
    };
    // Android Chrome grants a lock to a tap, and the view then stops following the finger (T116).
    let touched = false;
    const onCanvasPointer = (e: PointerEvent) => {
      touched = e.pointerType !== 'mouse';
    };
    const onCanvasClick = () => {
      const input = store.getState().input;
      if ((touched && store.getState().touch) || !canvas || input.mode !== 'explore' || document.pointerLockElement) return;
      try {
        // Chrome refuses a relock for about a second after the user leaves with
        // Escape; the pointerlockerror handler keeps explore unlocked in that case.
        Promise.resolve(canvas.requestPointerLock()).catch(() => {});
      } catch {
        // Older browsers throw synchronously instead.
      }
    };

    document.addEventListener('pointerlockchange', onLockChange);
    document.addEventListener('pointerlockerror', onLockError);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    document.addEventListener('keydown', onKeyDown);
    canvas?.addEventListener('pointerdown', onCanvasPointer);
    canvas?.addEventListener('click', onCanvasClick);
    const unsubscribe = store.subscribe(reconcile);
    if (import.meta.env.DEV) window.__input = () => store.getState().input;
    return () => {
      document.removeEventListener('pointerlockchange', onLockChange);
      document.removeEventListener('pointerlockerror', onLockError);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      document.removeEventListener('keydown', onKeyDown);
      canvas?.removeEventListener('pointerdown', onCanvasPointer);
      canvas?.removeEventListener('click', onCanvasClick);
      unsubscribe();
      delete window.__input;
    };
  }, [canvas]);
}
