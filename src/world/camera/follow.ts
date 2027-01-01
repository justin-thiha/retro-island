// T86: following the facilitator, the pure half. No React, no three.js.

import type { CameraMode } from '../../app/clientStore';
import type { PlayerView } from '../../retro/project';
import type { PlayerId } from '../../retro/types';
import { SPOTS, stationAt, type StationId } from '../stations/station';
import type { Vec3 } from '../vec3';
import { DEFAULT_PITCH, headOf, type Orbit, type Rig } from './rig';

/** How far behind the facilitator's head the first-person follower sits. */
export const FOLLOW_DISTANCE = 5;
/** Looser than the position damping, so a facilitator glancing about does not whip the view. */
const TURN_RATE = 5;
/** Seconds the camera takes between the player's own view and the facilitator's. */
export const GLIDE_SECONDS = 0.7;
/** A facilitator this far from the rig's target was moved (a gather, a respawn), not walking. */
const JUMP = 12;

/** Who this player may follow: the facilitator, while present and somebody else. */
export function followable(view: Pick<PlayerView, 'you' | 'facilitator' | 'players'>): PlayerId | null {
  const { facilitator, you, players } = view;
  if (facilitator === null || facilitator === you.id) return null;
  return players.some((p) => p.id === facilitator && p.present) ? facilitator : null;
}

/** The orbit right behind a body, looking the way it faces: `ry` faces (sin, cos), the camera's yaw (-sin, -cos). */
export function behind(ry: number): Orbit {
  return { yaw: ry + Math.PI, pitch: DEFAULT_PITCH, distance: FOLLOW_DISTANCE };
}

/**
 * The orbit to draw the facilitator from this frame. First person turns with them, the short way
 * round; the orbit view keeps the player's own angle and zoom, and only its target moves.
 */
export function followOrbit(orbit: Orbit, ry: number, mode: CameraMode, dt: number): Orbit {
  if (mode === 'orbit') return orbit;
  const to = behind(ry);
  const turn = Math.atan2(Math.sin(to.yaw - orbit.yaw), Math.cos(to.yaw - orbit.yaw));
  return { ...to, yaw: orbit.yaw + turn * (1 - Math.exp(-TURN_RATE * dt)) };
}

export function jumped(rig: Rig, feet: Vec3): boolean {
  const head = headOf(feet);
  return Math.hypot(head.x - rig.target.x, head.y - rig.target.y, head.z - rig.target.z) > JUMP;
}

/** The stop the facilitator stands at, whose panel the follower's board shows. */
export function facilitatorStop(fac: { readonly x: number; readonly z: number }): StationId | null {
  return stationAt(fac, SPOTS)?.id ?? null;
}
