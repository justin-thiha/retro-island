import { AnimationMixer, Vector3, type Object3D } from 'three';
import { beforeAll, describe, expect, test } from 'vitest';
import { handPoint, HOLD } from '../../toys/model';
import { REACH } from './armPose';
import { Holder, restItem } from './hold';
import { loadModel, type Model } from './modelFixture';

const TOYS = ['card', 'plane', 'ball'] as const;
const KINDS = [...TOYS, 'flag'] as const;
const LOOPS = ['idle', 'walk', 'run'] as const;
const SETTLED = 1;
const MITTEN = 0.08;
/** Half a card's cube, the ball's radius, the span of a plane's keel about its centre, all at full size, and the flag's grip, which is the mitten's centre. */
const HALF = { card: 0.575, ball: 0.4, plane: 0.42, flag: 0 } as const;

let model: Model;
beforeAll(async () => void (model = await loadModel()));

const node = (name: string): Object3D => {
  let found: Object3D | undefined;
  model.scene.traverse((o) => void (found ??= o.userData.name === name ? o : undefined));
  return found!;
};

/** The model playing a loop, posed frame by frame as HouseHead does. */
function playing(loop: string) {
  const bones = { hips: node('hips'), R: node('arm.R'), L: node('arm.L') };
  const mixer = new AnimationMixer(model.scene);
  mixer.clipAction(model.animations.find((c) => c.name === loop)!).play();
  const holder = new Holder(bones);
  const held = { current: restItem('card') };
  return {
    bones,
    held,
    frame(kind: (typeof KINDS)[number] | null, dt: number) {
      holder.lift();
      mixer.update(dt);
      held.current = holder.pose(kind, dt) ?? held.current;
      model.scene.updateMatrixWorld(true);
    },
    stop() {
      holder.lift();
      mixer.stopAllAction();
      mixer.uncacheRoot(model.scene);
    },
  };
}

/** The mitten's centre: the arm hangs from its bone at the spread baked into the mesh. */
function mitten(arm: Object3D, s: -1 | 1): Vector3 {
  const spread = 0.42;
  return arm.localToWorld(new Vector3(s * Math.sin(spread) * REACH, -Math.cos(spread) * REACH, 0));
}

describe.each(KINDS)('holding a %s', (kind) => {
  test.each(LOOPS)('keeps the mittens on it through the %s loop', (loop) => {
    const p = playing(loop);
    p.frame(kind, SETTLED);
    for (let i = 0; i < 30; i++) {
      p.frame(kind, 1 / 30);
      const near = kind === 'flag' ? 0.01 : HALF[kind] * HOLD[kind].scale + MITTEN + 0.05;
      expect(mitten(p.bones.R, -1).distanceTo(p.held.current.at)).toBeLessThan(near);
      if (kind !== 'flag' && HOLD[kind].hands === 2) expect(mitten(p.bones.L, 1).distanceTo(p.held.current.at)).toBeLessThan(near);
    }
    p.stop();
  });

  test('is drawn where a still body holds it, but for the bob', () => {
    const p = playing('idle');
    p.frame(kind, SETTLED);
    const rest = restItem(kind);
    expect(p.held.current.kind).toBe(kind);
    expect(p.held.current.at.distanceTo(rest.at)).toBeLessThan(0.03);
    expect(p.held.current.turn.angleTo(rest.turn)).toBeLessThan(0.05);
    p.stop();
  });

  test('does not lean further the longer it is held in the air, where the clip leaves the hips alone', () => {
    const p = playing('jump');
    p.frame(kind, SETTLED);
    const lean = p.bones.hips.quaternion.clone();
    for (let i = 0; i < 40; i++) p.frame(kind, 1 / 60);
    expect(p.bones.hips.quaternion.angleTo(lean)).toBeLessThan(0.01);
    p.stop();
  });

  test('gives the clip its bones back once let go, however long it was held', () => {
    const p = playing('walk');
    const free = playing('walk');
    for (let i = 0; i < 60; i++) p.frame(kind, 1 / 60);
    for (let i = 0; i < 60; i++) p.frame(null, 1 / 60);
    const after = Object.values(p.bones).map((b) => b.quaternion.clone());
    p.stop();
    free.frame(null, 2);
    Object.values(free.bones).forEach((b, i) => expect(b.quaternion.angleTo(after[i]!)).toBeLessThan(0.01));
    free.stop();
  });
});

test('the flag stays in the fist through a jump', () => {
  const p = playing('jump');
  p.frame('flag', SETTLED);
  const off = Array.from({ length: 40 }, () => {
    p.frame('flag', 1 / 30);
    return mitten(p.bones.R, -1).distanceTo(p.held.current.at);
  });
  p.stop();
  expect(Math.max(...off)).toBeLessThan(0.01);
});

test('the arms ease from one item to the next', () => {
  const p = playing('idle');
  p.frame('ball', SETTLED);
  const arms = [p.bones.R, p.bones.L];
  let before = arms.map((b) => b.quaternion.clone());
  for (let i = 0; i < 20; i++) {
    p.frame('flag', 1 / 60);
    arms.forEach((b, j) => expect(b.quaternion.angleTo(before[j]!)).toBeLessThan(0.3));
    before = arms.map((b) => b.quaternion.clone());
  }
  expect(mitten(p.bones.R, -1).distanceTo(p.held.current.at)).toBeLessThan(0.01);
  p.stop();
});

test.each(TOYS)('a still body holds a %s where the server checks reach from', (kind) => {
  const { x, y, z } = handPoint({ x: 0, y: 0, z: 0, ry: 0 }, kind);
  expect(restItem(kind).at.distanceTo(new Vector3(x, y, z))).toBeLessThan(1e-9);
});

test.each(['plane', 'flag'] as const)('one hand holds a %s, and the left arm keeps its swing', (kind) => {
  const p = playing('walk');
  p.frame(kind, SETTLED);
  const seen = new Set<string>();
  for (let i = 0; i < 10; i++) {
    p.frame(kind, 1 / 20);
    seen.add(p.bones.L.quaternion.x.toFixed(2));
  }
  expect(seen.size).toBeGreaterThan(3);
  p.stop();
});
