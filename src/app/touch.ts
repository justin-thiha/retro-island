// The pure half of touch on the island (T116): where the controls sit, from art/phone/phone.json, and what a finger's place means.
import { touch } from '../../art/phone/phone.json';

export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

/** Where the joystick's knob is on its unit disc, y down as on the screen. Zero inside the dead zone. */
export interface Stick extends Vec2 {
  readonly run: boolean;
}

export const STILL_STICK: Stick = { x: 0, y: 0, run: false };

export function stickFrom(origin: Vec2, at: Vec2, radius: number, deadZone: number, runAt: number): Stick {
  const x = (at.x - origin.x) / radius;
  const y = (at.y - origin.y) / radius;
  const far = Math.hypot(x, y);
  if (far <= deadZone) return STILL_STICK;
  const scale = Math.max(1, far);
  return { x: x / scale, y: y / scale, run: far >= runAt };
}

/** A drag in the units CameraRig gets from `movementX` and `movementY`. */
export function lookDelta(prev: Vec2, at: Vec2, sensitivity: number): Vec2 {
  return { x: (at.x - prev.x) * sensitivity, y: (at.y - prev.y) * sensitivity };
}

/** How much further off a pinch puts the camera: under 1 as the fingers spread. */
export function pinchRatio(prev: readonly [Vec2, Vec2], at: readonly [Vec2, Vec2]): number {
  const gap = ([a, b]: readonly [Vec2, Vec2]) => Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
  return gap(prev) / gap(at);
}

export type Orientation = 'portrait' | 'landscape';
export type TouchControl = keyof typeof touch.portrait & keyof typeof touch.landscape;

export interface Place {
  readonly anchor: string;
  readonly size: number;
  readonly offset: readonly number[];
}

export const placeOf = (orientation: Orientation, id: TouchControl): Place => touch[orientation][id];

export const { joystick: JOYSTICK, look: LOOK, wording: WORDING } = touch;
/** The widest the pill grows, and the space between the confidence numbers. The same both ways up. */
export const PILL_MAX_WIDTH = touch.portrait.interact.maxWidth;
export const CONFIDENCE_GAP = touch.portrait.confidence.gap;

/** An anchor and offset as CSS, inside the safe area. The bottom ones take theirs from touch.css, and also clear a facilitator's line (`--command-bar-h`). */
export function placeStyle({ anchor, offset: [x = 0, y = 0] }: Place): Readonly<Record<string, string>> {
  const [vertical = 'top', side = 'left'] = anchor.split('-');
  const lift = vertical === 'bottom' ? ' + var(--command-bar-h, 0px)' : '';
  return {
    [side]: `calc(env(safe-area-inset-${side}) + ${x}px)`,
    [vertical]: `calc(${vertical === 'bottom' ? 'var(--touch-safe-bottom)' : `env(safe-area-inset-${vertical})`} + ${y}px${lift})`,
  };
}
