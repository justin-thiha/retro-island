import { AdditiveAnimationBlendMode, AnimationMixer, AnimationUtils, Mesh, SkinnedMesh, Sphere, Vector3, type Object3D } from 'three';
import { expect, it } from 'vitest';
import { armGeometry } from './arms';
import { CULL_BOUND, CULL_SLACK, cullAsOne } from './cullBound';
import { Holder } from './hold';
import { loadModel } from './modelFixture';
import { chimneyOffset } from './preset';

const FPS = 10;
const LOOPS = ['idle', 'walk', 'run', 'jump'];

function node(root: Object3D, name: string): Object3D {
  let found: Object3D | undefined;
  root.traverse((o) => {
    if (!found && o.userData.name === name) found = o;
  });
  if (!found) throw new Error(`no ${name} node`);
  return found;
}

/** The sphere three tests a mesh against, in the root's frame. */
const boundOf = (mesh: Mesh) => (mesh as Mesh & { boundingSphere: Sphere }).boundingSphere.clone().applyMatrix4(mesh.matrixWorld);

/** How far inside its bound a mesh's farthest vertex is, as posed now. */
function clearance(mesh: Mesh): number {
  const bound = boundOf(mesh);
  const position = mesh.geometry.getAttribute('position');
  const v = new Vector3();
  let worst = Infinity;
  for (let i = 0; i < position.count; i++) {
    if (mesh instanceof SkinnedMesh) mesh.getVertexPosition(i, v);
    else v.fromBufferAttribute(position, i);
    worst = Math.min(worst, bound.radius - v.applyMatrix4(mesh.matrixWorld).distanceTo(bound.center));
  }
  return worst;
}

it('keeps every mesh inside its cull bound through every loop, empty-handed and holding each toy, and every act over idle, with the chimney at either end of the roof', { timeout: 120_000 }, async () => {
  const { scene, animations } = await loadModel();
  const meshes = scene.getObjectsByProperty('isMesh', true) as Mesh[];
  const body = node(scene, 'Body') as SkinnedMesh;
  const shoulders = ['arm.L', 'arm.R'].map((name) => node(scene, name));
  const arm = armGeometry(scene, 'L').getAttribute('position');
  let reach = 0;
  for (let i = 0; i < arm.count; i++) reach = Math.max(reach, new Vector3().fromBufferAttribute(arm, i).length());

  const byName = (name: string) => animations.find((c) => c.name === name)!;
  // As HouseHead plays them: the jump without its lift, which is the physics body's and moves the root and
  // the bound with it, and every act and blink additive over the idle loop.
  const jump = byName('jump').clone();
  for (const track of jump.tracks) {
    if (track.name !== 'hips.position') continue;
    for (let i = 1; i < track.values.length; i += 3) track.values[i] = 0;
  }
  const idle = byName('idle');
  const loops = [idle, byName('walk'), byName('run'), jump];
  const oneShots = animations.filter((c) => !LOOPS.includes(c.name)).map((c) => AnimationUtils.makeClipAdditive(c.clone(), 0));

  let worst = Infinity;
  let worstArm = Infinity;
  const holder = new Holder({ hips: node(scene, 'hips'), R: node(scene, 'arm.R'), L: node(scene, 'arm.L') });
  const at = new Vector3();
  const measure = () => {
    scene.updateMatrixWorld(true);
    for (const mesh of meshes) worst = Math.min(worst, clearance(mesh));
    // An arm posed to point any way from where this frame puts its shoulder.
    const bound = boundOf(body);
    for (const shoulder of shoulders) worstArm = Math.min(worstArm, bound.radius - shoulder.getWorldPosition(at).distanceTo(bound.center) - reach);
  };
  for (const chimneyX of [-0.5, 0.5]) {
    node(scene, 'Chimney').position.set(...chimneyOffset(chimneyX));
    cullAsOne(scene);
    const mixer = new AnimationMixer(scene);
    for (const clip of loops) {
      const action = mixer.clipAction(clip).play();
      for (let frame = 0; frame <= clip.duration * FPS; frame++) {
        action.time = frame / FPS;
        mixer.update(0);
        measure();
        for (const kind of ['card', 'plane', 'ball', 'flag'] as const) {
          holder.pose(kind, 1);
          measure();
          holder.lift();
        }
      }
      action.stop();
    }
    const under = mixer.clipAction(idle).play();
    for (const clip of oneShots) {
      const action = mixer.clipAction(clip, undefined, AdditiveAnimationBlendMode).play();
      for (let frame = 0; frame <= clip.duration * FPS; frame++) {
        action.time = frame / FPS;
        under.time = (frame % 2) * 0.5 * idle.duration;
        mixer.update(0);
        measure();
      }
      action.stop();
    }
    mixer.stopAllAction();
    mixer.uncacheRoot(scene);
  }
  expect(worst).toBeGreaterThan(CULL_SLACK);
  expect(worstArm).toBeGreaterThan(CULL_SLACK);
});

it('gives every mesh under the root the one bound, in the root frame, and turns its culling on', async () => {
  const { scene } = await loadModel();
  cullAsOne(scene);
  const meshes = scene.getObjectsByProperty('isMesh', true) as Mesh[];
  expect(meshes).toHaveLength(20);
  for (const mesh of meshes) {
    const bound = boundOf(mesh);
    expect(mesh.frustumCulled).toBe(true);
    expect(bound.center.distanceTo(CULL_BOUND.center)).toBeLessThan(1e-6);
    expect(bound.radius).toBeCloseTo(CULL_BOUND.radius, 6);
  }
});
