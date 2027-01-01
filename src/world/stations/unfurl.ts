// How far open a flag's cloth is (T93): rolled at the pole while its outcome is a draft, then let go
// on the spring in art/motion/motion.json.

import look from '../../../art/island/look.json';
import motion from '../../../art/motion/motion.json';
import { DURATION_MS } from '../motion/diff';

const [LONG, TALL, THICK] = look.stations.summit.furled.scale;

const { stiffness, damping, mass } = motion.spring;
const DECAY = damping / (2 * mass);
const TURN = Math.sqrt(stiffness / mass - DECAY ** 2);

/** 0 rolled, 1 open, `ms` after the cloth is let go. The spring runs a little past open on its way. */
export function openness(ms: number): number {
  // The spring is within a quarter of a percent of open by now.
  if (ms >= DURATION_MS.unfurl) return 1;
  const s = ms / 1000;
  return 1 - Math.exp(-DECAY * s) * (Math.cos(TURN * s) + (DECAY / TURN) * Math.sin(TURN * s));
}

/** The cloth's scale from the pole. */
export const clothScale = (open: number): readonly [number, number, number] => {
  const at = (rolled: number) => rolled + (1 - rolled) * open;
  return [at(LONG!), at(TALL!), at(THICK!)];
};
