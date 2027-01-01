import type { PlayerView } from '../retro/project';
import type { Mask } from '../world/transitions';

/** Plays a phase's cover over the change from `was`, or says it cannot. */
type Play = (mask: Mask, was: PlayerView) => boolean;

let play: Play | null = null;

/** The island, while it is up, draws the covers. Returns the undo. */
export function drawCovers(next: Play): () => void {
  play = next;
  return () => {
    if (play === next) play = null;
  };
}

export const playCover: Play = (mask, was) => play?.(mask, was) ?? false;
