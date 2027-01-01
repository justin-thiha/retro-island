import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Frustum, Group, InstancedMesh, Matrix4, MeshToonMaterial, Sphere, SphereGeometry, Vector4, type Material, type Mesh, type Object3D } from 'three';
import { NO_INK } from '../look/InkHull';
import { GRADIENT } from '../look/toon';

export const PUFF_RADIUS = 0.05;
const PUFF = new SphereGeometry(PUFF_RADIUS, 8, 6);
PUFF.computeBoundingSphere();
// Smoke is translucent, like water, so it is never inked.
const SMOKE = new MeshToonMaterial({ color: '#F4F1EA', transparent: true, opacity: 0.85, gradientMap: GRADIENT });
/** Every body in a full room of sixteen puffing and daydreaming at once. */
const CAPACITY = 16 * 10;

/** One body's smoke: spheres of PUFF_RADIUS before their scale, posed under its head. */
export interface Smoker {
  readonly head: Object3D;
  readonly puffs: readonly Object3D[];
}

/** Every mounted body's smoke, drawn by `Smoke`. */
export const smokers = new Set<Smoker>();

interface Drawn {
  readonly matrix: Matrix4;
  readonly z: number;
}

/**
 * Splits smoke, given farthest first, wherever another translucent thing sorts between two puffs.
 * `rivals` are those things' depths, in any order.
 */
export function smokeRuns<T extends { readonly z: number }>(puffs: readonly T[], rivals: readonly number[]): T[][] {
  const runs: T[][] = [];
  let last: T | undefined;
  for (const p of puffs) {
    const from = last;
    if (!from || rivals.some((r) => r <= from.z && r >= p.z)) runs.push([p]);
    else runs.at(-1)!.push(p);
    last = p;
  }
  return runs;
}

/** Whether the object and everything above it is visible. */
export function shown(o: Object3D | null): boolean {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}

function newRun(): InstancedMesh {
  const mesh = new InstancedMesh(PUFF, SMOKE, CAPACITY);
  mesh.name = 'smoke';
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.boundingSphere = new Sphere();
  mesh.layers.set(NO_INK);
  return mesh;
}

const projection = new Matrix4();
const frustum = new Frustum();
// Undivided, as three sorts: a puff just behind the camera is near, not infinitely far.
const centre = new Vector4();
const sphere = new Sphere();

function depthOf(mesh: Mesh): number {
  mesh.updateWorldMatrix(true, false);
  const own = (mesh as Mesh & { boundingSphere?: Sphere | null }).boundingSphere;
  if (!own && !mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
  const { x, y, z } = (own ?? mesh.geometry.boundingSphere!).center;
  return centre.set(x, y, z, 1).applyMatrix4(mesh.matrixWorld).applyMatrix4(projection).z;
}

function visiblePuffs(): Drawn[] {
  const out: Drawn[] = [];
  for (const { head, puffs } of smokers) {
    if (!puffs.some((p) => p.visible) || !shown(head)) continue;
    head.updateWorldMatrix(true, true);
    for (const p of puffs) {
      if (!p.visible || !frustum.intersectsSphere(sphere.copy(PUFF.boundingSphere!).applyMatrix4(p.matrixWorld))) continue;
      out.push({ matrix: p.matrixWorld, z: centre.setFromMatrixPosition(p.matrixWorld).applyMatrix4(projection).z });
    }
  }
  return out.sort((a, b) => b.z - a.z).slice(-CAPACITY);
}

/**
 * Draws every body's smoke as instances, farthest first as three sorts separate meshes. The sea and
 * the crystal's beam are translucent too and sort by depth among the puffs, so smoke on both sides of
 * one takes a draw for each side. Runs once the bodies and the camera are posed, before InkHull renders.
 */
export function Smoke() {
  const scene = useThree((s) => s.scene);
  const group = useRef<Group>(null);
  const first = useMemo(newRun, []);

  useFrame(({ camera }) => {
    const root = group.current;
    if (!root) return;
    camera.updateWorldMatrix(true, false);
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projection, camera.coordinateSystem, camera.reversedDepth);
    const puffs = visiblePuffs();

    const rivals: number[] = [];
    if (puffs.length > 1) {
      scene.traverseVisible((o) => {
        const mesh = o as Mesh;
        const material = mesh.material as Material | undefined;
        if (mesh.isMesh && material !== SMOKE && material?.transparent && mesh.renderOrder === 0) rivals.push(depthOf(mesh));
      });
    }
    const runs = smokeRuns(puffs, rivals);
    while (root.children.length < runs.length) root.add(newRun());
    root.children.forEach((o, i) => {
      const mesh = o as InstancedMesh;
      const run = runs[i] ?? [];
      mesh.count = run.length;
      mesh.visible = run.length > 0;
      if (!run.length) return;
      run.forEach((p, k) => mesh.setMatrixAt(k, p.matrix));
      mesh.instanceMatrix.needsUpdate = true;
      // three sorts the draw by this point.
      mesh.boundingSphere!.center.setFromMatrixPosition(run[0]!.matrix);
    });
  }, 0.9);

  return (
    <group ref={group}>
      <primitive object={first} />
    </group>
  );
}
