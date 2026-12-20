// The house-head's arm motion as pure functions of state and time, shared by both views.
// chibiArms is the arm part of art/house-head/build.py's idle(), gait() and jump() samplers,
// which bake the third-person clips, so the first-person arms swing in step with them.
// fpArms frames those same angles as first-person arms in camera space (-z forward, +y up).

import spec from '../../../art/house-head/spec.json';
import type { Vec3 } from '../vec3';
import type { Locomotion } from './locomotion';

const M = spec.base.motion;
const B = spec.base.body;

/** Gait angular rates in rad/s from build.py gait(); the walk clip lasts 2 pi / 7 s, the run clip 2 pi / 12 s. */
export const GAIT_RATE = { walk: 7, run: 12 } as const;
/** build.py idle(): breath = sin(t * 2.1). */
export const BREATH_RATE = 2.1;

export type Side = 'R' | 'L';
/** build.py SIDES: index 0 is the right arm (s = -1), index 1 the left (s = +1). */
export const SIDES = [
  { side: 'R', s: -1 },
  { side: 'L', s: 1 },
] as const satisfies readonly { side: Side; s: -1 | 1 }[];

export interface ChibiArms {
  /** Shoulder pitch per side [R, L]; positive swings the hand backwards. */
  readonly armX: readonly [number, number];
  /** Shoulder roll per side [R, L], added to the rest spread; s * armZ > 0 lifts the hand outwards. */
  readonly armZ: readonly [number, number];
  /** Body lift in metres: the hips' bob while walking, the head's breathing lift while idle. */
  readonly bob: number;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const c = clamp01(x);
  return c * c * (3 - 2 * c);
};

/** The chibi's arm pose `t` seconds into a locomotion loop, as its clips play it. */
export function chibiArms(loco: Locomotion, t: number): ChibiArms {
  if (loco === 'walk' || loco === 'run') {
    const run = loco === 'run';
    const f0 = GAIT_RATE[loco];
    const swing = Math.sin(t * f0) * M.stride * (run ? 1.2 : 0.8);
    return { armX: [-swing * 0.9, swing * 0.9], armZ: [0, 0], bob: Math.abs(Math.cos(t * f0)) * M.bob * (run ? 2.2 : 1.4) };
  }
  if (loco === 'jump') return { armX: [0, 0], armZ: [-0.6, 0.6], bob: 0 };
  const breath = Math.sin(t * BREATH_RATE);
  return { armX: [0, 0], armZ: [-breath * 0.03, breath * 0.03], bob: breath * M.bob * 0.12 };
}

/** What the hands hold. `cradle` is two-handed: a card cube. */
export type Hold = 'none' | 'cradle';

/** A one-shot hand gesture: reach and close on a pickup, flick on a throw, let go on a drop, tap on E. */
export type Gesture = 'grab' | 'throw' | 'drop' | 'tap';

export const GESTURE_SECONDS: Readonly<Record<Gesture, number>> = { grab: 0.4, throw: 0.35, drop: 0.25, tap: 0.3 };

export interface ArmsState {
  readonly loco: Locomotion;
  /** Seconds since `loco` last changed; the chibi restarts its loop clip then too. */
  readonly locoTime: number;
  readonly hold: Hold;
  /** The latest gesture and its age in seconds, or null. */
  readonly gesture: { readonly kind: Gesture; readonly age: number } | null;
}

export interface FpArm {
  readonly shoulder: Vec3;
  /** Mitten centre, always REACH from the shoulder: the arm is rigid. */
  readonly hand: Vec3;
}

export interface FpArms {
  readonly R: FpArm;
  readonly L: FpArm;
  /** Where a held object's centre sits, in camera space; null with empty hands. */
  readonly anchor: Vec3 | null;
}

export interface View {
  /** Vertical field of view in degrees. */
  readonly fov: number;
  readonly aspect: number;
}

/** Shoulder to mitten centre, from the spec's arm: the lathe span plus the hand's drop below it. */
export const REACH = Math.max(0.05, B.armLength - B.limbThickness * 1.1) + B.limbThickness * 0.35;
/** A held card cube's edge in first person, so it fits between the mittens. */
export const HELD_SIZE = 0.13;

const REF_FOV = 75;
const REF_ASPECT = 16 / 9;

// Right-hand framing at the reference view; the left mirrors x. Shoulders sit below and
// outside the view so only the forearm and mitten show in the lower corners.
// The arm is rigid, so a pose is a mitten point and the way the forearm points; the
// shoulder follows, out of view below the frame.
const REST = { hand: { x: 0.42, y: -0.27, z: -0.6 }, dir: { x: -0.15, y: 0.6, z: -0.78 } };
// Two-handed cradle: hands either side of the anchor, lower right of the crosshair.
const CRADLE = { anchor: { x: 0.17, y: -0.3, z: -0.66 }, dir: { x: -0.45, y: 0.4, z: -0.8 }, gap: (HELD_SIZE + B.limbThickness * 2.2) / 2 };

const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const add = (a: Vec3, b: Vec3): Vec3 => v(a.x + b.x, a.y + b.y, a.z + b.z);
const lerp = (a: Vec3, b: Vec3, k: number): Vec3 => v(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k);
const mirror = (p: Vec3, s: number): Vec3 => v(-s * p.x, p.y, p.z);

/** How far into a hold the hands are: 0 free, 1 holding. */
export function holdWeight(state: ArmsState): number {
  const g = state.gesture;
  const p = g ? g.age / GESTURE_SECONDS[g.kind] : 1;
  if (state.hold !== 'none') return g?.kind === 'grab' ? smooth(p / 0.6) : 1;
  if (g && (g.kind === 'throw' || g.kind === 'drop')) return 1 - smooth(p / (g.kind === 'throw' ? 0.5 : 1));
  return 0;
}

/** Scales camera-space x and y so the arms keep their place on screen across the allowed FOV range. */
function frame(p: Vec3, view: View): Vec3 {
  const k = Math.tan((view.fov * Math.PI) / 360) / Math.tan((REF_FOV * Math.PI) / 360);
  const kx = k * Math.min(1.2, Math.max(0.6, view.aspect / REF_ASPECT));
  return v(p.x * kx, p.y * k, p.z);
}

function place(hand: Vec3, dir: Vec3): FpArm {
  const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
  const k = REACH / len;
  return { shoulder: v(hand.x - dir.x * k, hand.y - dir.y * k, hand.z - dir.z * k), hand };
}

/** First-person arms at `state`: the chibi's swing for the locomotion, blended into the hold and gestures. */
export function fpArms(state: ArmsState, view: View): FpArms {
  const chibi = chibiArms(state.loco, state.locoTime);
  const air = state.loco === 'jump' ? smooth(state.locoTime / 0.15) : 1;
  const w = holdWeight(state);
  const g = state.gesture;
  const p = g ? clamp01(g.age / GESTURE_SECONDS[g.kind]) : 1;
  const pulse = g ? Math.sin(Math.PI * p) : 0;
  // The body's bob lifts both arms against the steady eye; a held object rides along.
  const bob = v(0, chibi.bob * 0.5, 0);
  const anchor = add(CRADLE.anchor, bob);

  const arm = (i: 0 | 1): FpArm => {
    const { side, s } = SIDES[i];
    // The chibi's own angles: a forward swing (armX < 0) carries the mitten ahead and tips
    // the forearm up; an outward roll spreads it and lifts it.
    const swing = chibi.armX[i] * (1 - w);
    const out = s * chibi.armZ[i] * air * (1 - w * 0.8);
    let hand = add(mirror(REST.hand, s), v(s * -out * 0.25, -swing * 0.07 + out * 0.15, swing * 0.16));
    let dir = add(mirror(REST.dir, s), v(0, -swing * 0.35, 0));

    hand = lerp(hand, add(anchor, v(-s * CRADLE.gap, -0.01, 0)), w);
    dir = lerp(dir, mirror(CRADLE.dir, s), w);
    hand = add(hand, bob);
    if (g?.kind === 'grab') hand = add(hand, v(-s * 0.05 * pulse, 0.02 * pulse, -0.12 * pulse));
    if (g?.kind === 'throw') {
      hand = add(hand, v(-s * 0.02 * pulse, 0.08 * pulse, -0.12 * pulse));
      dir = add(dir, v(0, 0.5 * pulse, 0));
    }
    if (g?.kind === 'tap' && side === 'R') hand = add(hand, v(-0.03 * pulse, 0.03 * pulse, -0.1 * pulse));
    return place(frame(hand, view), dir);
  };
  const R = arm(0);
  const L = arm(1);

  let held: Vec3 | null = null;
  if (state.hold === 'cradle') held = v((R.hand.x + L.hand.x) / 2, (R.hand.y + L.hand.y) / 2 + 0.01, (R.hand.z + L.hand.z) / 2);
  return { R, L, anchor: held };
}
