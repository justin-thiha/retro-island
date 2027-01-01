import { useEffect, useEffectEvent, useLayoutEffect, useState, type RefObject } from 'react';

/** The width of `ref` in px. Hidden it has none, so the last one is kept. */
export function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      if (el.clientWidth > 0) setWidth(el.clientWidth);
    };
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, [ref]);
  return width;
}

/** While `on`, Escape does this instead of closing the board, wherever the focus is. */
export function useEscape(on: boolean, act: () => void): void {
  const run = useEffectEvent(act);
  useEffect(() => {
    if (!on) return;
    const down = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing) return;
      run();
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', down, true);
    return () => window.removeEventListener('keydown', down, true);
  }, [on]);
}

/**
 * When `ref` leaves the page with the focus inside it, moves the focus to the first of `next` found in the
 * scene. It blurs while the node is still attached: Firefox sends no focusout when a focused element is
 * removed, which would leave the input mode stuck in typing.
 */
export function useFocusHandoff(ref: RefObject<HTMLElement | null>, ...next: readonly string[]): void {
  const targets = next.join('|');
  useLayoutEffect(() => {
    const el = ref.current;
    const scene = el?.closest('.summit');
    return () => {
      const active = document.activeElement;
      if (!el || !(active instanceof HTMLElement) || !el.contains(active)) return;
      active.blur();
      queueMicrotask(() => {
        if (document.activeElement !== document.body) return;
        const to = targets.split('|').map((s) => scene?.querySelector<HTMLElement>(s)).find((x) => !!x);
        to?.focus({ preventScroll: true });
      });
    };
  }, [ref, targets]);
}
