import motion from '../../../../art/motion/motion.json';
import { reducedMotion } from '../../../app/motion';
import type { ColumnSpec } from '../../../retro/formats';
import type { PublicCard } from '../../../retro/project';
import { revealPlan, WOBBLE_MS } from './monolith';

/** From art/gather/lab.html: how long the whole batch lies blank before the first flip. */
const BLANK_MS = 820;

const { flipMs, liftPx, landingWobble } = motion.reveal;

/** The numbers gather.css animates with, so the stylesheet repeats none of them. */
export const MOTION_VARS: Readonly<Record<`--${string}`, string>> = {
  '--spring': `${motion.spring.durationS}s`,
  '--blank': `${BLANK_MS}ms`,
  '--flip': `${flipMs}ms`,
  '--lift': `${liftPx}px`,
  '--wobble-time': `${WOBBLE_MS}ms`,
  '--wobble': `${landingWobble}`,
};

/** Whether someone could be watching `el`: the board can be closed, turned to the crystal or in a background tab. */
const onScreen = (el: HTMLElement) => !document.hidden && el.getClientRects().length > 0;

/**
 * Turns a batch that has just been drawn blank, then flips it card by card. Every card is already in
 * its final place, so off screen or under reduced motion there is nothing to do, and stopping early
 * leaves the end state. Returns the stop.
 */
export function playReveal(root: HTMLElement, batch: readonly PublicCard[], columns: readonly ColumnSpec[]): () => void {
  if (!onScreen(root) || reducedMotion()) return () => {};
  const flips = revealPlan(batch, columns, motion.reveal).flatMap(({ id, delayMs }) => {
    const el = root.querySelector<HTMLElement>(`[data-card-revealed="${id}"]`);
    return el ? [{ el, delayMs, tall: el.offsetHeight }] : [];
  });
  for (const { el, delayMs, tall } of flips) {
    el.style.setProperty('--at', `${delayMs}ms`);
    el.style.setProperty('--tall', `${tall}px`);
    el.classList.add('flipping');
  }
  // The attribute goes too, so a card ends with the same markup as on a page that never saw it flip.
  const stop = () => {
    clearTimeout(timer);
    closed.disconnect();
    for (const { el } of flips) {
      el.classList.remove('flipping');
      el.removeAttribute('style');
    }
  };
  const timer = setTimeout(stop, BLANK_MS + (flips.at(-1)?.delayMs ?? 0) + flipMs + WOBBLE_MS);
  // A board closed and reopened would start every animation again from blank.
  const closed = new ResizeObserver(() => {
    if (!onScreen(root)) stop();
  });
  closed.observe(root);
  return stop;
}
