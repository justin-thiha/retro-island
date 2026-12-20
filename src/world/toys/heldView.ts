import type { Vec3 } from '../vec3';
import { HELD_SIZE } from '../character/armPose';
import { BLOCK_SIZE } from '../stations/layout';

/** A carried card cube's scale in first person, sized to sit between the mittens. */
export const HELD_VIEW_SCALE = HELD_SIZE / BLOCK_SIZE;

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
