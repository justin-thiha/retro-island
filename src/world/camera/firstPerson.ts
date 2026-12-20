import type { Vec3 } from '../vec3';

// Shares its yaw with the orbit rig and the player: the body faces
// (-sin yaw, -cos yaw), which is also where the orbit camera looks.
export interface Look {
  readonly yaw: number;
  readonly pitch: number;
}

export const EYE_HEIGHT = 1.5;
export const MAX_LOOK_PITCH = 1.45;
// Radians per pixel of mouse movement at sensitivity 1.
export const LOOK_RATE = 0.0025;

export function lookBy(look: Look, dx: number, dy: number, sensitivity: number): Look {
  const pitch = look.pitch - dy * LOOK_RATE * sensitivity;
  return {
    yaw: look.yaw - dx * LOOK_RATE * sensitivity,
    pitch: Math.min(MAX_LOOK_PITCH, Math.max(-MAX_LOOK_PITCH, pitch)),
  };
}

export function eyeOf(feet: Vec3): Vec3 {
  return { x: feet.x, y: feet.y + EYE_HEIGHT, z: feet.z };
}

export function lookDirection(look: Look): Vec3 {
  const cp = Math.cos(look.pitch);
  return { x: -Math.sin(look.yaw) * cp, y: Math.sin(look.pitch), z: -Math.cos(look.yaw) * cp };
}
