import { useLayoutEffect, type RefObject } from 'react';
import { Color, Object3D, type InstancedMesh } from 'three';
import type { Point } from './layout';

export interface Placed extends Point {
  readonly yaw?: number;
}

/** Instance capacity in steps, so a growing list remounts the mesh rarely. Use it as the mesh key. */
export function capacityFor(n: number): number {
  return Math.max(16, 2 ** Math.ceil(Math.log2(Math.max(1, n))));
}

/**
 * Writes one instance per item: matrix, optional colour, and the per-instance metadata
 * the dev hook and the aim read, all in the same commit so they never disagree.
 */
export function useInstances<T extends Placed>(
  mesh: RefObject<InstancedMesh | null>,
  items: readonly T[],
  options: { readonly colour?: (item: T) => string; readonly tag?: (mesh: InstancedMesh) => void; readonly lift?: number } = {},
): void {
  const { colour, tag, lift = 0 } = options;
  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const o = new Object3D();
    const c = new Color();
    items.forEach((it, i) => {
      o.position.set(it.x, it.y + lift, it.z);
      o.rotation.set(0, it.yaw ?? 0, 0);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      if (colour) m.setColorAt(i, c.set(colour(it)));
    });
    m.count = items.length;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    // Raycasts and frustum culling both test this sphere, so it must follow the instances.
    m.computeBoundingSphere();
    tag?.(m);
  });
}
