import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AnimationClip, Object3D } from 'three';
import type { Vec3 } from '../vec3';
import { armGeometry } from './arms';
import { chibiArms, fpArms, GAIT_RATE, GESTURE_SECONDS, REACH, type ArmsState, type View } from './armPose';
import type { Locomotion } from './locomotion';

function loadModel(): Promise<{ scene: Object3D; animations: AnimationClip[] }> {
  const buf = readFileSync(new URL('../../../public/models/house-head.glb', import.meta.url));
  const data = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return new Promise((resolve, reject) => new GLTFLoader().parse(data, '', resolve, reject));
}

const at = (loco: Locomotion, locoTime = 0, extra: Partial<ArmsState> = {}): ArmsState => ({ loco, locoTime, hold: 'none', gesture: null, ...extra });
const ndc = (p: Vec3, { fov, aspect }: View) => {
  const t = Math.tan((fov * Math.PI) / 360);
  return { x: p.x / (-p.z * t * aspect), y: p.y / (-p.z * t) };
};
const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const VIEWS: View[] = [60, 75, 90, 100].map((fov) => ({ fov, aspect: 16 / 9 }));
// A mitten is about 0.09 across at 0.3 to 0.45 away, so its centre this far out keeps it clear of the crosshair.
const CLEAR = 0.3;

describe('chibiArms agrees with the third-person clips', () => {
  it('swings the arms at the walk and run clips own period and angle', async () => {
    const { animations } = await loadModel();
    for (const loco of ['walk', 'run'] as const) {
      const clip = animations.find((c) => c.name === loco)!;
      expect(clip.duration).toBeCloseTo((2 * Math.PI) / GAIT_RATE[loco], 2);
      const track = clip.tracks.find((t) => t.name === 'armL.quaternion')!;
      for (let k = 0; k < track.times.length; k += 3) {
        const angle = 2 * Math.asin(track.values[k * 4]!);
        expect(chibiArms(loco, track.times[k]!).armX[1]).toBeCloseTo(angle, 2);
      }
    }
  });
});

describe('fpArms framing', () => {
  const poses: [string, ArmsState][] = [
    ['idle', at('idle', 1)],
    ['walk', at('walk', 0.3)],
    ['run', at('run', 0.2)],
    ['jump', at('jump', 0.5)],
    ['holding', at('walk', 0.4, { hold: 'cradle' })],
    ['grabbing', at('idle', 1, { hold: 'cradle', gesture: { kind: 'grab', age: 0.2 } })],
    ['throwing', at('idle', 1, { gesture: { kind: 'throw', age: 0.17 } })],
    ['tapping', at('idle', 1, { gesture: { kind: 'tap', age: 0.15 } })],
  ];

  it.each(poses)('keeps the mittens in the lower corners and off the crosshair while %s, at 60 to 100 degrees', (_, state) => {
    for (const view of VIEWS) {
      const { R, L, anchor } = fpArms(state, view);
      const r = ndc(R.hand, view);
      const l = ndc(L.hand, view);
      expect(r.y).toBeLessThan(-0.2);
      expect(l.y).toBeLessThan(-0.2);
      expect(r.y).toBeGreaterThan(-1);
      expect(l.y).toBeGreaterThan(-1);
      expect(Math.hypot(r.x, r.y)).toBeGreaterThan(CLEAR);
      expect(Math.hypot(l.x, l.y)).toBeGreaterThan(CLEAR);
      if (state.hold === 'none') {
        expect(r.x).toBeGreaterThan(0.2);
        expect(l.x).toBeLessThan(-0.2);
      }
      if (anchor) expect(Math.hypot(ndc(anchor, view).x, ndc(anchor, view).y)).toBeGreaterThan(CLEAR);
    }
  });

  it('keeps the arm rigid at the spec arm length', () => {
    for (const [, state] of poses) {
      const { R, L } = fpArms(state, VIEWS[1]!);
      expect(dist(R.shoulder, R.hand)).toBeCloseTo(REACH, 6);
      expect(dist(L.shoulder, L.hand)).toBeCloseTo(REACH, 6);
    }
  });
});

describe('fpArms motion', () => {
  const view = VIEWS[1]!;
  const travel = (loco: Locomotion, seconds: number) => {
    const start = fpArms(at(loco, 0), view).R.hand;
    let far = 0;
    for (let t = 0; t < seconds; t += 1 / 60) far = Math.max(far, dist(start, fpArms(at(loco, t), view).R.hand));
    return far;
  };

  it('breathes gently at idle, swings walking, pumps harder sprinting', () => {
    const idle = travel('idle', 3);
    const walk = travel('walk', 1);
    const run = travel('run', 1);
    expect(idle).toBeGreaterThan(0);
    expect(walk).toBeGreaterThan(idle * 5);
    expect(run).toBeGreaterThan(walk * 1.2);
  });

  it('swings the two arms in opposition while walking', () => {
    const quarter = (Math.PI / 2) / GAIT_RATE.walk;
    const { R, L } = fpArms(at('walk', quarter), view);
    const rest = fpArms(at('idle', 0), view);
    expect(Math.sign(R.hand.z - rest.R.hand.z)).toBe(-Math.sign(L.hand.z - rest.L.hand.z));
  });

  it('cradles a held object between the mittens and reaches out to pick it up', () => {
    const held = fpArms(at('idle', 1, { hold: 'cradle' }), view);
    expect(held.anchor).not.toBeNull();
    expect(dist(held.anchor!, held.R.hand)).toBeLessThan(0.2);
    expect(dist(held.anchor!, held.L.hand)).toBeLessThan(0.2);
    expect(held.R.hand.x).toBeGreaterThan(held.L.hand.x);
    expect(fpArms(at('idle', 1), view).anchor).toBeNull();
    const mid = fpArms(at('idle', 1, { hold: 'cradle', gesture: { kind: 'grab', age: GESTURE_SECONDS.grab / 2 } }), view);
    expect(mid.R.hand.z).toBeLessThan(held.R.hand.z - 0.02);
  });

  it('flicks forward on a throw and taps with the right hand only', () => {
    const rest = fpArms(at('idle', 1), view);
    const flick = fpArms(at('idle', 1, { gesture: { kind: 'throw', age: 0.05 } }), view);
    expect(flick.R.hand.z).toBeLessThan(rest.R.hand.z - 0.02);
    const tap = fpArms(at('idle', 1, { gesture: { kind: 'tap', age: GESTURE_SECONDS.tap / 2 } }), view);
    expect(tap.R.hand.z).toBeLessThan(rest.R.hand.z - 0.05);
    expect(dist(tap.L.hand, rest.L.hand)).toBeLessThan(1e-9);
  });
});

describe('armGeometry', () => {
  it('lifts each arm out of the Body mesh, hanging from the shoulder', async () => {
    const { scene } = await loadModel();
    for (const side of ['L', 'R'] as const) {
      const g = armGeometry(scene, side);
      g.computeBoundingBox();
      const box = g.boundingBox!;
      expect(g.index!.count / 3).toBeGreaterThan(100);
      expect(box.max.y).toBeLessThan(0.05);
      expect(box.min.y).toBeCloseTo(-REACH - 0.06, 1);
      // The rest spread carries the left hand out to +x and the right to -x.
      expect(side === 'L' ? box.max.x : -box.min.x).toBeGreaterThan(0.15);
    }
  });
});
