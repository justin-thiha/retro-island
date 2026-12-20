const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** The enabled, visible controls inside `roots`, in document order within each root, roots in the order given. */
export function controls(...roots: readonly (HTMLElement | null)[]): HTMLElement[] {
  return roots.flatMap((root) =>
    root === null
      ? []
      : [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !el.matches(':disabled') && el.getClientRects().length > 0),
  );
}

/** Tab inside a modal: moves focus to the next control in `roots`, wrapping at either end. */
export function cycle(roots: readonly (HTMLElement | null)[], back: boolean): void {
  const list = controls(...roots);
  if (list.length === 0) return;
  const i = list.indexOf(document.activeElement as HTMLElement);
  const next = back ? (i <= 0 ? list.length - 1 : i - 1) : i === -1 || i === list.length - 1 ? 0 : i + 1;
  list[next]?.focus();
}
