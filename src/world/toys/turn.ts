// How a throwable is turned, as pure functions of its throw and its age, so every client draws
// the same one. A plane's nose is its +z.

import { Euler, Quaternion, Vector3 } from 'three';
import look from '../../../art/island/look.json';
import { GRAVITY, type Throw } from '../../toys/arc';
import { BALL_RADIUS } from './home';

const { plane } = look.throwables;

/** Radians per second a thrown ball spins, slow enough that its panels still read. */
const BALL_SPIN = 5;
/** The ball's turn at rest, as the look-dev lab shows it. */
const BALL_REST = new Quaternion().setFromEuler(new Euler(0.5, 0.4, 0.35));
/** Nose down by this, the edge of the keel lies along the ground. */
const KEEL_PITCH = Math.atan2(plane.keel, plane.length);

/** Origin above the ground when lying on it. */
export const GROUND_LIFT = { ball: BALL_RADIUS, plane: (plane.length / 2) * Math.sin(KEEL_PITCH) + plane.thickness / 2 } as const;

const euler = (pitch: number, yaw: number) => new Quaternion().setFromEuler(new Euler(pitch, yaw, 0, 'YXZ'));

/** Facing `yaw` as a player does: 0 looks along +z. */
export const facing = (yaw: number): Quaternion => euler(0, yaw);

const throwYaw = (t: Throw) => Math.atan2(t.v.x, t.v.z);

/** Standing nose up in the crate, keel to +z. */
export const PLANE_HOME = euler(-Math.PI / 2, 0);

/** In flight the nose follows the velocity. */
export function planeInAir(t: Throw, ms: number): Quaternion {
  const vy = t.v.y + (GRAVITY * ms) / 1000;
  return euler(-Math.atan2(vy, Math.hypot(t.v.x, t.v.z)), throwYaw(t));
}

/** Landed, it lies on its keel, facing the way it was thrown. */
export function planeOnGround(t: Throw): Quaternion {
  return euler(KEEL_PITCH, throwYaw(t));
}

export const ballAtRest = (): Quaternion => BALL_REST.clone();

/** Rolling forwards over its line of flight, `ms` after the throw. */
export function ballInAir(t: Throw, ms: number): Quaternion {
  const yaw = throwYaw(t);
  const axis = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  return new Quaternion().setFromAxisAngle(axis, (BALL_SPIN * ms) / 1000).multiply(BALL_REST);
}
