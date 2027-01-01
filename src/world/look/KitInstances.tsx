import { useLayoutEffect, useRef } from 'react';
import { Euler, Matrix4, Quaternion, Vector3, type InstancedMesh } from 'three';
import { useKit, type KitId } from './kit';
import { toonMaterial } from './toon';

export type Scale = number | readonly [number, number, number];

/** A placement matrix: position, yaw, optional pitch and roll, and a uniform or per-axis scale. */
export function place(x: number, y: number, z: number, yaw = 0, scale: Scale = 1, tilt: readonly [number, number] = [0, 0]): Matrix4 {
  const s = typeof scale === 'number' ? new Vector3(scale, scale, scale) : new Vector3(...scale);
  const q = new Quaternion().setFromEuler(new Euler(tilt[0], yaw, tilt[1], 'YXZ'));
  return new Matrix4().compose(new Vector3(x, y, z), q, s);
}

/** Every placement of one kit piece as one instanced draw, casting no shadow. Pieces that cast one belong in the Scenery mesh. */
export function KitInstances({ piece, at }: { readonly piece: KitId; readonly at: readonly Matrix4[] }) {
  const geometry = useKit(piece);
  const mesh = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    at.forEach((matrix, i) => m.setMatrixAt(i, matrix));
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [at, geometry]);
  return <instancedMesh key={at.length} ref={mesh} name={`kit-${piece}`} args={[geometry, toonMaterial('white', { vertexColors: true, kind: 'instanced' }), at.length]} receiveShadow />;
}
