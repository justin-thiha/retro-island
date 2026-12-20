export type Locomotion = 'idle' | 'walk' | 'run' | 'jump';

export interface Motion {
  readonly moving: boolean;
  readonly running: boolean;
  readonly airborne: boolean;
}

export const STILL: Motion = { moving: false, running: false, airborne: false };

export function locomotion({ moving, running, airborne }: Motion): Locomotion {
  if (airborne) return 'jump';
  if (moving) return running ? 'run' : 'walk';
  return 'idle';
}

export const sameMotion = (a: Motion, b: Motion) => a.moving === b.moving && a.running === b.running && a.airborne === b.airborne;

/** Planar speeds between WALK_SPEED (11) and RUN_SPEED (19); two thresholds so a speed near one never flickers. */
export const RUN_ENTER = 16;
export const RUN_EXIT = 14;
/** Height above the ground that reads as a jump or a fall; interpolating across a slope stays well under it. */
export const AIRBORNE_HEIGHT = 0.15;
const SPEED_SMOOTHING = 0.12;

export interface RemoteSample {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly moving: boolean;
  readonly groundY: number;
}

export interface RemoteTracker {
  readonly x: number;
  readonly z: number;
  readonly speed: number;
  readonly motion: Motion;
}

export function trackRemote(prev: RemoteTracker | null, s: RemoteSample, dt: number): RemoteTracker {
  const airborne = s.y - s.groundY > AIRBORNE_HEIGHT;
  if (!prev || dt <= 0) return { x: s.x, z: s.z, speed: 0, motion: { moving: s.moving, running: false, airborne } };
  const raw = Math.hypot(s.x - prev.x, s.z - prev.z) / dt;
  const speed = prev.speed + (raw - prev.speed) * Math.min(1, dt / SPEED_SMOOTHING);
  const running = s.moving && (prev.motion.running ? speed > RUN_EXIT : speed > RUN_ENTER);
  return { x: s.x, z: s.z, speed, motion: { moving: s.moving, running, airborne } };
}
