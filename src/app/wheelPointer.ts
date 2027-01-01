import { REACTIONS, type Reaction } from '../toys/reactions';

/** Pixels of mouse travel from the wheel's centre: below the first nothing is picked, and the second is as far as it goes. */
const DEAD_ZONE = 18;
const REACH = 72;

const SECTOR = (2 * Math.PI) / REACTIONS.length;

/** Where a reaction sits on the wheel, from its centre with y down: the first at the top, then clockwise. */
export function ringPoint(reaction: Reaction): { readonly x: number; readonly y: number } {
  const angle = REACTIONS.indexOf(reaction) * SECTOR;
  return { x: Math.sin(angle) * REACH, y: -Math.cos(angle) * REACH };
}

export interface Pointer {
  readonly x: number;
  readonly y: number;
}
export const CENTRE: Pointer = { x: 0, y: 0 };

/** Held to the wheel, so turning back takes as little travel as it took to get there. */
export function movePointer({ x, y }: Pointer, dx: number, dy: number): Pointer {
  const to = { x: x + dx, y: y + dy };
  const far = Math.hypot(to.x, to.y);
  return far <= REACH ? to : { x: (to.x * REACH) / far, y: (to.y * REACH) / far };
}

export function pickAt({ x, y }: Pointer): Reaction | null {
  if (Math.hypot(x, y) < DEAD_ZONE) return null;
  const sector = Math.round(Math.atan2(x, -y) / SECTOR);
  return REACTIONS[(sector + REACTIONS.length) % REACTIONS.length]!;
}
