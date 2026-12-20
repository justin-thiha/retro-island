import { useLayoutEffect, useRef } from 'react';
import { Color, Euler, Matrix4, Quaternion, Vector3, type InstancedMesh } from 'three';
import { useKit, type KitId, type Recolour } from './kit';
import { PALETTE, type PaletteRole } from './palette';
import { toonMaterial, type Paint } from './toon';

export type Scale = number | readonly [number, number, number];

/** A placement matrix: position, yaw, optional pitch and roll, and a uniform or per-axis scale. */
export function place(x: number, y: number, z: number, yaw = 0, scale: Scale = 1, tilt: readonly [number, number] = [0, 0]): Matrix4 {
  const s = typeof scale === 'number' ? new Vector3(scale, scale, scale) : new Vector3(...scale);
  const q = new Quaternion().setFromEuler(new Euler(tilt[0], yaw, tilt[1], 'YXZ'));
  return new Matrix4().compose(new Vector3(x, y, z), q, s);
}

interface KitInstancesProps {
  readonly piece: KitId;
  readonly at: readonly Matrix4[];
  readonly recolour?: Recolour;
  /** Draws only the parts painted these roles, so one piece can be split across draws. */
  readonly only?: readonly Paint[];
  /** A palette role per placement, multiplied into the piece's vertex colours (paint those parts 'white'). */
  readonly tints?: readonly PaletteRole[];
  readonly castShadow?: boolean;
}

/** Every placement of one kit piece as one instanced draw. */
export function KitInstances({ piece, at, recolour, only, tints, castShadow = true }: KitInstancesProps) {
  const geometry = useKit(piece, recolour, only ?? null);
  const mesh = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    at.forEach((matrix, i) => m.setMatrixAt(i, matrix));
    const c = new Color();
    tints?.forEach((role, i) => m.setColorAt(i, c.set(PALETTE[role])));
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.count = at.length;
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [at, geometry, tints]);
  return (
    <instancedMesh
      key={at.length}
      ref={mesh}
      args={[geometry, toonMaterial('white', { vertexColors: true }), at.length]}
      castShadow={castShadow}
      receiveShadow
    />
  );
}
