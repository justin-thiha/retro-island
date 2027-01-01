import { Box3, Mesh, SkinnedMesh, type Object3D } from 'three';
import { expect, it } from 'vitest';
import { armGeometry } from './arms';
import { loadModel } from './modelFixture';

// Measured on the uncompressed export of art/house-head/build.py. The quantised model stays within a millimetre.
const MM = 0.001;
const ARM_L = { min: [-0.0427, -0.3263, -0.08], max: [0.1918, 0.0121, 0.1016] };
const CHIMNEY = { min: [0.1476, 0.963, -0.1468], max: [0.2876, 1.2305, -0.0068] };

function node(root: Object3D, name: string): Object3D {
  let found: Object3D | undefined;
  root.traverse((o) => {
    if (!found && o.userData.name === name) found = o;
  });
  if (!found) throw new Error(`no ${name} node`);
  return found;
}

function expectBounds(box: Box3, { min, max }: { min: readonly number[]; max: readonly number[] }) {
  [...box.min.toArray(), ...box.max.toArray()].forEach((v, i) => expect(Math.abs(v - [...min, ...max][i]!)).toBeLessThan(MM));
}

it('keeps every node and clip the app finds by name', async () => {
  const { scene, animations } = await loadModel();
  const names = new Set<string>();
  scene.traverse((o) => void (o.userData.name && names.add(o.userData.name as string)));
  // prettier-ignore
  expect([...names].sort()).toEqual([
    'Armature', 'Body', 'Chimney', 'ChimneyTop', 'Door_arched', 'Door_round', 'Door_square', 'Eyes_arched', 'Eyes_round', 'Eyes_square',
    'House', 'Lids_arched', 'Lids_round', 'Lids_square', 'arm.L', 'arm.R', 'head', 'hips', 'leg.L', 'leg.R',
    'lid.L', 'lid.R', 'lid_arched.L', 'lid_arched.R', 'root', 'spine',
  ]);
  expect(animations.map((c) => c.name).sort()).toEqual([
    'blink', 'daydream', 'daydream_mirror', 'idle', 'jump', 'look', 'look_mirror', 'rock', 'run', 'tilt', 'tilt_mirror', 'walk', 'wiggle',
  ]);
});

it('draws every mesh but the chimney skinned', async () => {
  const { scene } = await loadModel();
  const plain: string[] = [];
  scene.traverse((o) => {
    if (o instanceof Mesh && !(o instanceof SkinnedMesh)) plain.push((o.material as { name: string }).name);
  });
  expect(plain.sort()).toEqual(['Roof', 'Trim']);
  expect(node(scene, 'Chimney').getObjectsByProperty('isMesh', true)).toHaveLength(2);
});

it('stands the chimney and its smoke where the export did, with the node itself unscaled', async () => {
  const { scene } = await loadModel();
  scene.updateMatrixWorld(true);
  const chimney = node(scene, 'Chimney');
  expectBounds(new Box3().setFromObject(chimney, true), CHIMNEY);
  expect(chimney.scale.toArray()).toEqual([1, 1, 1]);
  expect(chimney.position.y).toBeCloseTo(0.5922, 4);
  expect(node(chimney, 'ChimneyTop').position.toArray()).toEqual([0, expect.closeTo(0.165, 4), 0]);
});

it('lifts arms of the exported size', async () => {
  const { scene } = await loadModel();
  const left = armGeometry(scene, 'L');
  left.computeBoundingBox();
  expect(left.index!.count).toBe(1176);
  expectBounds(left.boundingBox!, ARM_L);
  const right = armGeometry(scene, 'R');
  right.computeBoundingBox();
  expectBounds(right.boundingBox!, { min: [-ARM_L.max[0]!, ARM_L.min[1]!, ARM_L.min[2]!], max: [-ARM_L.min[0]!, ARM_L.max[1]!, ARM_L.max[2]!] });
});
