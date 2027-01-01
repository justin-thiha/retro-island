import { BufferAttribute, BufferGeometry, Color, Matrix3, Matrix4, MeshToonMaterial, Vector3, type Object3D, type SkinnedMesh } from 'three';
import { useGLTF } from '@react-three/drei';
import { assetUrl } from '../../app/config';
import { GRADIENT } from '../look/toon';
import type { Side } from './armPose';

/** The house-head model both views draw from. */
const modelUrl = () => assetUrl('models/house-head.glb');

export const useHouseHeadModel = () => useGLTF(modelUrl(), false, true);

export function preloadHouseHead(): void {
  useGLTF.preload(modelUrl(), false, true);
}

/** The character's toon material: the first-person hands in their preset colour (spec.json materials.Tint), or white under a body's baked colours. */
export function tintMaterial(colour: Color | string): MeshToonMaterial {
  return new MeshToonMaterial({ color: colour, gradientMap: GRADIENT });
}

/**
 * One arm of the house-head's Body mesh (lathe arm, mitten and thumb), in its bone's frame:
 * the shoulder at the origin, hanging down -y at the rest spread, the thumb towards +z.
 * The arms are rigidly skinned to arm.L and arm.R, so their triangles lift out whole.
 */
export function armGeometry(scene: Object3D, side: Side): BufferGeometry {
  let body: SkinnedMesh | undefined;
  scene.traverse((o) => {
    if (!body && o.userData.name === 'Body' && (o as SkinnedMesh).isSkinnedMesh) body = o as SkinnedMesh;
  });
  if (!body) throw new Error('house-head.glb has no Body mesh');
  const bone = body.skeleton.bones.findIndex((b) => b.userData.name === `arm.${side}`);
  if (bone < 0) throw new Error(`house-head.glb has no arm.${side} bone`);

  const g = body.geometry;
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const skin = g.getAttribute('skinIndex');
  const weight = g.getAttribute('skinWeight');
  const toBone = new Matrix4().multiplyMatrices(body.skeleton.boneInverses[bone]!, body.bindMatrix);
  const normalToBone = new Matrix3().getNormalMatrix(toBone);

  const remap = new Map<number, number>();
  const positions: number[] = [];
  const normals: number[] = [];
  const p = new Vector3();
  const n = new Vector3();
  const mine = (i: number) => skin.getX(i) === bone && weight.getX(i) > 0.5;
  const take = (i: number) => {
    let j = remap.get(i);
    if (j !== undefined) return j;
    j = remap.size;
    remap.set(i, j);
    p.fromBufferAttribute(pos, i).applyMatrix4(toBone);
    n.fromBufferAttribute(nor, i).applyMatrix3(normalToBone).normalize();
    positions.push(p.x, p.y, p.z);
    normals.push(n.x, n.y, n.z);
    return j;
  };

  const index: number[] = [];
  const count = g.index ? g.index.count : pos.count;
  const at = (k: number) => (g.index ? g.index.getX(k) : k);
  for (let k = 0; k < count; k += 3) {
    const a = at(k);
    const b = at(k + 1);
    const c = at(k + 2);
    if (mine(a) && mine(b) && mine(c)) index.push(take(a), take(b), take(c));
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  out.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  out.setIndex(index);
  out.computeBoundingSphere();
  return out;
}
