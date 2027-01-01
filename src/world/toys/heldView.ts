import type { Vec3 } from '../vec3';
import { HELD_SIZE } from '../character/armPose';
import { BLOCK_SIZE } from '../stations/layout';
import { HOLD, type ToyKind } from '../../toys/model';

/**
 * Each kind's scale in first person. A card is sized to sit between the mittens; the ball and
 * a plane fill more of the cradle, and stay below the crosshair (T70).
 */
export const VIEW_SCALE: Readonly<Record<ToyKind, number>> = { card: HELD_SIZE / BLOCK_SIZE, ball: 0.28, plane: 0.45 };

/** Items are small in the hand, and grow to `full` size over the start of a throw. */
const GROW_MS = 250;
export function thrownScale(kind: ToyKind, full: number, ageMs: number): number {
  const from = HOLD[kind].scale;
  return from + (full - from) * Math.min(1, Math.max(0, ageMs / GROW_MS));
}

/** The world point of a camera-space offset (x right, y up, -z ahead) from the eye. */
export function heldViewPoint(eye: Vec3, forward: Vec3, up: Vec3, at: Vec3): Vec3 {
  const right = {
    x: forward.y * up.z - forward.z * up.y,
    y: forward.z * up.x - forward.x * up.z,
    z: forward.x * up.y - forward.y * up.x,
  };
  const f = -at.z;
  return {
    x: eye.x + forward.x * f + right.x * at.x + up.x * at.y,
    y: eye.y + forward.y * f + right.y * at.x + up.y * at.y,
    z: eye.z + forward.z * f + right.z * at.x + up.z * at.y,
  };
}
