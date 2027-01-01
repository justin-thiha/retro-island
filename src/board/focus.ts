const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** The enabled, visible controls inside `roots`, in document order within each root, roots in the order given. */
export function controls(...roots: readonly (HTMLElement | null)[]): HTMLElement[] {
  return roots.flatMap((root) =>
    root === null
      ? []
      : [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !el.matches(':disabled') && el.getClientRects().length > 0),
  );
}

/**
 * Tab inside a modal: moves focus to the next control in `roots`, wrapping at either end. From something focused
 * that is not a control itself, such as a vote plinth, it goes on from that place in the document.
 */
export function cycle(roots: readonly (HTMLElement | null)[], back: boolean): void {
  const list = controls(...roots);
  if (list.length === 0) return;
  const active = document.activeElement ?? document.body;
  const toward = back ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
  const ahead = list.filter((el) => active.compareDocumentPosition(el) & toward);
  (back ? (ahead.at(-1) ?? list.at(-1)) : (ahead[0] ?? list[0]))?.focus();
}
