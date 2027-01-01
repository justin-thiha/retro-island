import { AnimationMixer, type BufferAttribute, Color, Mesh, MeshToonMaterial, SkinnedMesh, Vector3, type Camera, type Object3D, type Scene, type WebGLRenderer } from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { expect, it } from 'vitest';
import { INK_ONLY, NO_INK } from '../look/InkHull';
import { mergeBody, type Paint } from './mergedBody';
import { loadModel } from './modelFixture';

const WORN = ['Body', 'House', 'Eyes_arched', 'Door_round'];
const paintName = (mesh: Mesh) => (mesh.material as { name: string }).name as Paint;

/** The named node a mesh hangs under, itself included. */
function partOf(o: Object3D | null): string {
  for (; o; o = o.parent) if (/^(Body|House|Chimney|Eyes_|Door_|Lids_)/.test(String(o.userData.name))) return o.userData.name as string;
  return '';
}

const wears = (mesh: Mesh) => {
  const part = partOf(mesh);
  return part === 'Chimney' ? 'chimney' : part === 'Lids_arched' ? 'lids' : WORN.includes(part) ? 'body' : null;
};

interface Corner {
  readonly at: Vector3;
  readonly normal: Vector3;
  /** The baked colour, white before the merge. */
  readonly colour: Color;
}

/** Where a mesh's triangles stand and face as posed, over a stretch of its index. */
function corners(mesh: Mesh, start = 0, count = mesh.geometry.index!.count): Corner[] {
  const index = mesh.geometry.index!;
  return Array.from({ length: count }, (_, k) => {
    const i = index.getX(start + k);
    const at = new Vector3().fromBufferAttribute(mesh.geometry.getAttribute('position'), i);
    const normal = new Vector3().fromBufferAttribute(mesh.geometry.getAttribute('normal'), i);
    // A normal is skinned as the step between two points, which is what three's shader does with it.
    const tip = at.clone().add(normal);
    for (const v of [at, tip]) {
      if (mesh instanceof SkinnedMesh) mesh.applyBoneTransform(i, v);
      v.applyMatrix4(mesh.matrixWorld);
    }
    const baked = mesh.geometry.getAttribute('color');
    return { at, normal: tip.sub(at).normalize(), colour: baked ? new Color().fromBufferAttribute(baked as BufferAttribute, i) : new Color(1, 1, 1) };
  });
}

/** Blinds, roof, walls, chimney cap, trim, door, panes: the order the merged index holds them in. */
const inDrawOrder = (mesh: Mesh) => {
  const paint = paintName(mesh);
  if (wears(mesh) === 'lids') return 0;
  if (paint === 'Trim') return wears(mesh) === 'chimney' ? 3 : 4;
  return { Roof: 1, Tint: 2, Door: 5, Glass: 6 }[paint];
};

/** What one draw of a mesh covers, as three would read it. */
function drawn(mesh: Mesh, pass: 'onBeforeRender' | 'onBeforeShadow' = 'onBeforeRender'): Corner[] {
  const none = null as never;
  if (pass === 'onBeforeRender') mesh.onBeforeRender(none as WebGLRenderer, none as Scene, none as Camera, mesh.geometry, none, none);
  else mesh.onBeforeShadow(none, none, none, none, none, none, none);
  return corners(mesh, mesh.geometry.drawRange.start, mesh.geometry.drawRange.count);
}

/** Corners pair up in turn: `inDrawOrder` puts the separate meshes in the merged index's order. */
function expectSame(got: Corner[], want: Corner[]) {
  expect(got).toHaveLength(want.length);
  expect(Math.max(...got.map((c, i) => c.at.distanceTo(want[i]!.at)))).toBeLessThan(1e-5);
  expect(Math.max(...got.map((c, i) => c.normal.angleTo(want[i]!.normal)))).toBeLessThan(0.01);
}

const COLOURS: Readonly<Record<Paint, Color>> = { Tint: new Color('#c86432'), Roof: new Color('#32c864'), Door: new Color('#6432c8'), Trim: new Color('#c8c832'), Glass: new Color('#ffffff') };

it('draws the paints, the panes, the shadow and the ink where the separate meshes stood, mid-blink and mid-stride', { timeout: 30_000 }, async () => {
  const { scene, animations } = await loadModel();
  const before = cloneSkinned(scene);
  const after = cloneSkinned(scene);
  const body = mergeBody(after, wears, COLOURS, new MeshToonMaterial());
  const old = (before.getObjectsByProperty('isMesh', true) as Mesh[]).sort((a, b) => inDrawOrder(a) - inDrawOrder(b));
  const merged = after.getObjectsByProperty('isMesh', true) as SkinnedMesh[];

  for (const [clip, time] of [['blink', 0.5], ['walk', 0.3]] as const) {
    const found = animations.find((c) => c.name === clip)!;
    for (const root of [before, after]) {
      const mixer = new AnimationMixer(root);
      mixer.clipAction(found).play();
      mixer.setTime(time * found.duration);
      root.updateMatrixWorld(true);
    }
    for (const lidsShown of [false, true]) {
      body.lidsShown = lidsShown;
      const visible = old.filter((m) => wears(m) && (lidsShown || wears(m) !== 'lids'));
      const at = (pick: (m: Mesh) => boolean) => visible.filter(pick).flatMap((m) => corners(m));
      const opaque = visible.filter((m) => paintName(m) !== 'Glass');
      const painted = drawn(merged.find((m) => m.name === 'Painted')!);
      expectSame(painted, opaque.flatMap((m) => corners(m)));
      const want = opaque.flatMap((m) => corners(m).map(() => COLOURS[paintName(m)].getHex()));
      expect(painted.map((c) => c.colour.getHex())).toEqual(want);
      expectSame(drawn(merged.find((m) => m.name === 'Glass')!), at((m) => paintName(m) === 'Glass'));
      expectSame(drawn(merged.find((m) => m.name === 'Ink')!), at(() => true));
      // The face and the blinds cast nothing.
      expectSame(drawn(merged.find((m) => m.castShadow)!, 'onBeforeShadow'), at((m) => ['Body', 'House', 'Chimney'].includes(partOf(m))));
    }
  }
});

it('costs a character one draw for its paints, one for its panes, one shadow and one ink hull', async () => {
  const { scene } = await loadModel();
  const root = cloneSkinned(scene);
  const glass = new MeshToonMaterial();
  mergeBody(root, wears, COLOURS, glass);
  const meshes = root.getObjectsByProperty('isMesh', true) as Mesh[];
  const on = (layer: number) => meshes.filter((m) => m.layers.mask === 1 << layer);
  const [painted, panes] = on(NO_INK).map((m) => m.material as MeshToonMaterial);
  expect(on(NO_INK)).toHaveLength(2);
  expect(panes).toBe(glass);
  expect(painted!.color.getHex()).toBe(0xffffff);
  // Both read the vertices' colours, or the paints would draw white and the two would need a shader each.
  expect([painted!.vertexColors, panes!.vertexColors]).toEqual([true, true]);
  expect(on(INK_ONLY)).toHaveLength(1);
  expect(meshes).toHaveLength(3);
  expect(meshes.filter((m) => m.castShadow)).toHaveLength(1);
});
