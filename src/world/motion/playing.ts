// The motions playing now, each as an offset from where its item rests. The state has already changed: this only eases what is drawn.

import motion from '../../../art/motion/motion.json';
import { STOPS } from '../ground/stops';
import { FLAT } from '../signLayout';
import { BLOCK_SIZE, PEBBLE_RADIUS, type Point } from '../stations/layout';
import { openness } from '../stations/unfurl';
import { gsap } from './clock';
import { DURATION_MS, type Motion, type MotionKey, type MotionKind } from './diff';

export interface Pose {
  /** Metres from the resting spot. */
  x: number;
  y: number;
  z: number;
  /** About the item's own x, y and z. */
  turn: number;
  yaw: number;
  roll: number;
  scale: number;
  /** Height alone. */
  tall: number;
  /** A flag's cloth: 0 rolled, 1 open. */
  open: number;
  /** How much bigger the campfire's flame burns. */
  flare: number;
}

export const REST: Readonly<Pose> = { x: 0, y: 0, z: 0, turn: 0, yaw: 0, roll: 0, scale: 1, tall: 1, open: 1, flare: 0 };

/** When each kind comes down. */
export const LANDS_MS = { land: 420, flip: motion.reveal.flipMs, settle: 300, unfurl: 240, topple: 380, carry: 460, catch: 260 } as const satisfies Partial<Record<MotionKind, number>>;

const { flipMs, ease, liftPx, landingWobble } = motion.reveal;
const flipEase = gsap.parseEase(ease);
/** The lab's cards stand this many pixels tall. */
const LAB_CARD_PX = 76;
const LIFT = (liftPx / LAB_CARD_PX) * BLOCK_SIZE;
const HALF = BLOCK_SIZE / 2;
const ARC = 1.2;

const { x: sx, z: sz } = STOPS.signs;
const uphill = Math.hypot(STOPS.summit.x - sx, STOPS.summit.z - sz);
const HEAVE = { x: (0.8 * (STOPS.summit.x - sx)) / uphill, z: (0.8 * (STOPS.summit.z - sz)) / uphill };

type Timeline = ReturnType<typeof gsap.timeline>;

/** Keeps the foot of something `half` tall below its centre where it stands. */
const footed = (pose: Pose, half: number) => () => {
  pose.y = (pose.tall - 1) * half;
};

function squash(tl: Timeline, pose: Pose, half: number, by: number) {
  const onUpdate = footed(pose, half);
  tl.to(pose, { tall: 1 - by, duration: 0.05, ease: 'power1.out', onUpdate }).to(pose, { tall: 1, duration: 0.07, ease: 'power1.inOut', onUpdate });
}

/** The lab's flip (art/motion/lab.html `revealJob`), with the rise a turning cube needs to clear the ground. */
function flipAt(pose: Pose, ms: number) {
  const p = Math.min(1, ms / flipMs);
  const rise = Math.sin(Math.PI * p);
  const w = Math.max(0, ms - flipMs) / 1000;
  const k = 1 - w / ((DURATION_MS.flip - flipMs) / 1000);
  const wobbles = p === 1 && k > 0;
  pose.turn = Math.PI * (1 - flipEase(p));
  pose.scale = 1 + (wobbles ? landingWobble * 0.4 * Math.sin(2 * Math.PI * 8 * w) * k ** 3 : p < 1 ? 0.05 * rise : 0);
  pose.roll = wobbles ? (landingWobble * 20 * Math.sin(2 * Math.PI * 6 * w) * k ** 2 * Math.PI) / 180 : 0;
  const reach = pose.scale * (Math.abs(Math.cos(pose.turn)) + Math.abs(Math.sin(pose.turn)));
  pose.y = (p < 1 ? LIFT * rise : 0) + HALF * (reach - 1);
}

/** Each kind puts its pose at the start, then hands the timeline the way back to rest. */
const TIMELINES: Readonly<Record<MotionKind, (tl: Timeline, pose: Pose, from: Point) => void>> = {
  land(tl, pose, from) {
    const t = { p: 0 };
    const fly = () => {
      const left = 1 - t.p;
      pose.x = from.x * left;
      pose.y = from.y * left + ARC * 4 * t.p * left;
      pose.z = from.z * left;
      // Small at first: a full block leaving the writer's own hands would fill a first-person view.
      pose.scale = Math.min(1, 0.3 + t.p);
    };
    fly();
    tl.to(t, { p: 1, duration: LANDS_MS.land / 1000, ease: 'none', onUpdate: fly });
    squash(tl, pose, HALF, 0.16);
  },
  flip(tl, pose) {
    const t = { ms: 0 };
    flipAt(pose, 0);
    tl.to(t, { ms: DURATION_MS.flip, duration: DURATION_MS.flip / 1000, ease: 'none', onUpdate: () => flipAt(pose, t.ms) });
  },
  settle(tl, pose) {
    pose.y = 2;
    tl.to(pose, { y: 0, duration: LANDS_MS.settle / 1000, ease: 'power2.in' });
    squash(tl, pose, PEBBLE_RADIUS, 0.3);
  },
  grow(tl, pose) {
    const onUpdate = footed(pose, HALF);
    pose.tall = 0.02;
    onUpdate();
    tl.to(pose, { tall: 1, duration: DURATION_MS.grow / 1000, ease: 'back.out(1.7)', onUpdate });
  },
  unfurl(tl, pose) {
    const t = { ms: 0 };
    pose.open = 0;
    tl.to(t, { ms: DURATION_MS.unfurl, duration: DURATION_MS.unfurl / 1000, ease: 'none', onUpdate: () => (pose.open = openness(t.ms)) });
    const up = 0.11;
    tl.to(pose, { y: 0.35, duration: up, ease: 'power2.out' }, 0);
    tl.to(pose, { y: 0, duration: LANDS_MS.unfurl / 1000 - up, ease: 'power2.in' }, up);
  },
  topple(tl, pose) {
    pose.turn = -FLAT.lean;
    pose.y = -FLAT.lift;
    tl.to(pose, { turn: 0, y: 0, duration: LANDS_MS.topple / 1000, ease: 'power2.in' });
    tl.to(pose, { turn: 0.14, duration: 0.08, ease: 'power1.out' }).to(pose, { turn: 0, duration: 0.1, ease: 'power1.in' });
  },
  carry(tl, pose) {
    const up = 0.24;
    tl.to(pose, { ...HEAVE, y: 0.9, roll: 0.22, duration: up, ease: 'power2.out' });
    tl.to(pose, { x: 0, y: 0, z: 0, roll: 0, duration: LANDS_MS.carry / 1000 - up, ease: 'power2.in' });
    tl.to(pose, { tall: 0.94, duration: 0.04 }).to(pose, { tall: 1, duration: 0.06 });
  },
  catch(tl, pose) {
    pose.y = 1.8;
    tl.to(pose, { y: 0, duration: LANDS_MS.catch / 1000, ease: 'power2.in' });
    tl.to(pose, { flare: 0.55, duration: 0.08, ease: 'power2.out' }).to(pose, { flare: 0, duration: 0.2, ease: 'power1.inOut' });
  },
};

interface Playing {
  readonly pose: Pose;
  readonly timeline: Timeline;
  readonly ended?: () => void;
}
const active = new Map<MotionKey, Playing>();

export const poseOf = (key: MotionKey): Pose | undefined => active.get(key)?.pose;
export const anyPlaying = (): boolean => active.size > 0;
export const clockMs = (): number => gsap.globalTimeline.time() * 1000;

function stop(key: MotionKey) {
  const was = active.get(key);
  if (!was) return;
  active.delete(key);
  was.timeline.kill();
  was.ended?.();
}

export function stopAll(which: (key: MotionKey) => boolean = () => true): void {
  for (const key of [...active.keys()]) if (which(key)) stop(key);
}

interface Told {
  /** As it comes down, at `LANDS_MS`. Never for one stopped before. */
  readonly landed?: () => void;
  readonly ended?: () => void;
}

/** Starts a motion, its item in the starting pose from now on, delay included. Returns when it begins to move, on GSAP's clock. */
export function play({ key, kind, delayMs }: Motion, from: Point = REST, { landed, ended }: Told = {}): number {
  stop(key);
  const pose = { ...REST };
  const timeline = gsap.timeline({ delay: delayMs / 1000, onComplete: () => stop(key) });
  TIMELINES[kind](timeline, pose, from);
  if (landed && kind !== 'grow') timeline.call(landed, undefined, LANDS_MS[kind] / 1000);
  active.set(key, { pose, timeline, ended });
  return timeline.startTime() * 1000;
}
