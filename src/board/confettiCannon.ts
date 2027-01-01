// Behind confetti.ts's dynamic import, so the effects file stays out of the first download with canvas-confetti.

import type { Options } from 'canvas-confetti';
import confetti from 'canvas-confetti';
import fx from '../../art/motion/fx.json';
import { PALETTE, type PaletteRole } from '../world/look/palette';

const { confetti: tuned, colours } = fx.effects.confettiBoard;
/** The width the numbers were tuned at, and the least a narrower board shrinks them. */
const TUNED_WIDTH = 640;
const LEAST = 0.6;

/** One burst from each lower corner of a page `width` wide, with `share` of the flakes. */
export function bursts(width: number, share: number): Options[] {
  const { originY, particleCount, angle, startVelocity, gravity, scalar, ...rest } = tuned;
  const k = Math.max(width / TUNED_WIDTH, LEAST);
  return [0, 1].map((side) => ({
    ...rest,
    particleCount: Math.round(particleCount * share),
    angle: side === 0 ? angle : 180 - angle,
    startVelocity: startVelocity * k,
    gravity: gravity * k,
    scalar: scalar * k,
    origin: { x: side, y: originY },
    colors: colours.map((role) => PALETTE[role as PaletteRole]),
    disableForReducedMotion: true,
  }));
}

// No worker: a host page's content security policy may refuse one made from a blob. It draws over the whole page
// at canvas-confetti's own z-index of 100, above the board's 12, and lets every click through.
export const cannon = confetti.create(undefined, { resize: true, useWorker: false, disableForReducedMotion: true });
