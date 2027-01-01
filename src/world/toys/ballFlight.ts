import type { Carry } from '../../toys/model';
import type { Vec3 } from '../vec3';

type Thrown = Extract<Carry, { at: 'thrown' }>;

/** The throw the ball is on, as this page knows it. */
export interface BallFlight {
  readonly thrown: Thrown;
  /** Its landing is still to show. */
  readonly due: boolean;
}

const same = (a: Vec3, b: Vec3) => a.x === b.x && a.y === b.y && a.z === b.z;
const sameThrow = (a: Thrown, b: Thrown) => same(a.throw.from, b.throw.from) && same(a.throw.v, b.throw.v);
const landsAt = (c: Thrown) => c.thrownAt + c.landing.ms;

/** Takes in what the room says of the ball. A throw already down when this page first hears of it, or down in the water, shows no landing. */
export function hearOfBall(known: BallFlight | null, carry: Carry | undefined, now: number): BallFlight | null {
  if (carry?.at !== 'thrown') return null;
  if (known && sameThrow(known.thrown, carry)) return { thrown: carry, due: known.due };
  return { thrown: carry, due: !carry.landing.wet && now < landsAt(carry) };
}

/** Later than this the moment has gone: the page drew nothing while the ball came down. */
const LATE_MS = 500;

/** Where the ball comes down in this frame, once per throw. */
export function ballLands(flight: BallFlight | null, now: number): { readonly flight: BallFlight | null; readonly at: Vec3 | null } {
  if (!flight?.due || now < landsAt(flight.thrown)) return { flight, at: null };
  return { flight: { ...flight, due: false }, at: now - landsAt(flight.thrown) < LATE_MS ? flight.thrown.landing.at : null };
}
