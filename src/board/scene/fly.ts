export interface Point {
  readonly x: number;
  readonly y: number;
}

/**
 * Starts `el` at `from` (in the units of its own transform) and lets its CSS transition carry it to
 * the place its state already gives it. While the board is hidden, or under reduced motion, there
 * is no transition to run, so it is simply in place.
 */
export function flyFrom(el: HTMLElement, from: Point): void {
  el.style.transition = 'none';
  el.style.transform = `translate(${from.x}px, ${from.y}px)`;
  el.getBoundingClientRect();
  el.style.transition = '';
  el.style.transform = '';
}
