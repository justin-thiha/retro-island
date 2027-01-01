// When a thrown player comes down (T79). The room tells every page of the launch, and each page shows the landing when the body it draws comes down.

import fx from '../../../art/motion/fx.json';
import { RIDE_HEIGHT } from '../../toys/stack';
import { AIRBORNE_HEIGHT } from '../character/locomotion';
import type { Ground } from '../ground/ground';
import { SWIM_FLOOR } from '../ground/height';
import type { Vec3 } from '../vec3';
import { carriedAt, launch, step, SUBSTEP } from './controller';

/** Between a hop off a mount (6.5 m/s) and a throw (17). */
const THROWN_SPEED = 10;

export const isThrow = (v: Vec3) => Math.hypot(v.x, v.y, v.z) > THROWN_SPEED;

/** How far the drawn body can be behind the player: about 400 ms of waiting and network, and slow frames. A jump takes longer, so the end of one is never taken for the landing. */
const DRAWN_LATE_MS = 700;
/** Lower than a rider's feet ever are, and higher than a body that lands and jumps between two poses is drawn. */
const TOUCHED = 0.8 * RIDE_HEIGHT;
const STILL = { forward: 0, right: 0, run: false, jump: false, yaw: 0 };

/** When a body launched from `from` is down, in ms. */
function flightMs(from: Vec3, v: Vec3, ground: Ground): number {
  let ms = 0;
  for (let s = launch(carriedAt(from), v); s.mode.kind === 'flung' && ms < 10_000; ms += 1000 * SUBSTEP) s = step(s, STILL, ground, SUBSTEP, 'closed', null);
  return ms;
}

/** Another player's throw, from the launch the room tells of to the landing this page draws. */
export class RemoteThrow {
  /** `air` is the last pose drawn off the ground. The first ones are late poses of the ride. */
  private flight: { readonly dueAt: number; air: { readonly height: number; readonly sinking: boolean } | null } | null = null;

  /** `from` is where their feet were last drawn. */
  launched(from: Vec3, v: Vec3, ground: Ground, now: number): void {
    this.flight = isThrow(v) ? { dueAt: now + flightMs(from, v, ground), air: null } : null;
  }

  cancel(): void {
    this.flight = null;
  }

  /** Call with each pose drawn off a mount. True once per throw, on the one that comes down. */
  lands({ x, y, z }: Vec3, ground: Ground, now: number): boolean {
    const { flight } = this;
    if (!flight) return false;
    if (now > flight.dueAt + DRAWN_LATE_MS) {
      this.cancel();
      return false;
    }
    const { air } = flight;
    const height = y - Math.max(ground.heightAt(x, z), SWIM_FLOOR);
    const down = height <= AIRBORNE_HEIGHT;
    // They jumped again before a pose showed them down.
    const bounced = air !== null && air.sinking && height > air.height && air.height < TOUCHED;
    // Before it is due, a body near the ground is only passing over it.
    if (air && now > flight.dueAt && (down || bounced)) {
      this.cancel();
      return true;
    }
    if (!down) flight.air = { height, sinking: air !== null && (height < air.height || (height === air.height && air.sinking)) };
    return false;
  }
}

const { freezeMs } = fx.effects.impactPlayer;
// How impactPlayer poses the body in art/motion/fx-lab.html.
const SQUASHED = 0.62;
const RECOVER_MS = 270;
const TINT = 0.6;
/** How much longer than the last frame the next one may be and still end within freezeMs. */
const UNEVEN_MS = 5;

/** What a landing does to the drawn body: its height, its tint towards `card`, and how much of the way back to the spot it came down on. Null once it is over. */
export function landingPose(ageMs: number, frameMs: number): { readonly tall: number; readonly tint: number; readonly back: number } | null {
  // Let go on the last frame that keeps it within freezeMs, never on the one after.
  if (ageMs <= 0 || ageMs + frameMs + UNEVEN_MS <= freezeMs) return { tall: SQUASHED, tint: TINT, back: 1 };
  const u = (ageMs + frameMs - freezeMs) / RECOVER_MS;
  if (u >= 1) return null;
  const left = 1 - u;
  return { tall: 1 - (1 - SQUASHED) * left ** 2 * Math.cos(6 * (1 - left)), tint: 0, back: left ** 3 };
}
