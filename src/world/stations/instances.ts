import { useLayoutEffect, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { Color, Object3D, type InstancedMesh, type Matrix4 } from 'three';
import { anyPlaying, REST, type Pose } from '../motion/playing';
import type { Point } from './layout';

export interface Placed extends Point {
  readonly yaw?: number;
  /** Tipped about its own x, after the yaw. */
  readonly lean?: number;
}

/** The motion an item is in, if any (T79). */
export type PoseOf<T> = (item: T, i: number) => Readonly<Pose> | undefined;

/** Instance capacity in steps, so a growing list remounts the mesh rarely. Use it as the mesh key. */
export function capacityFor(n: number): number {
  return Math.max(16, 2 ** Math.ceil(Math.log2(Math.max(1, n))));
}

const scratch = new Object3D();
const tint = new Color();

/** Where an item is drawn, its motion included. The matrix is reused by the next call. */
export function placed(it: Placed, pose: Readonly<Pose> = REST, lift = 0, [w, h, d]: readonly [number, number, number] = [1, 1, 1]): Matrix4 {
  scratch.position.set(it.x + pose.x, it.y + lift + pose.y, it.z + pose.z);
  scratch.rotation.set((it.lean ?? 0) + pose.turn, (it.yaw ?? 0) + pose.yaw, pose.roll, 'YXZ');
  scratch.scale.set(w * pose.scale, h * pose.scale * pose.tall, d * pose.scale);
  scratch.updateMatrix();
  return scratch.matrix;
}

/** Draws the items in motion each frame, and each once more where it rests. Costs nothing while nothing plays. */
export function useMoving<T>(items: readonly T[], pose: PoseOf<T> | undefined, draw: (item: T, i: number, pose: Readonly<Pose> | undefined) => void, drawn: () => void): void {
  const moving = useRef<ReadonlySet<number>>(new Set());
  const inMotion = () => new Set(pose && anyPlaying() ? items.flatMap((it, i) => (pose(it, i) ? [i] : [])) : []);
  useLayoutEffect(() => {
    moving.current = inMotion();
  });
  useFrame(() => {
    if (!pose || (moving.current.size === 0 && !anyPlaying())) return;
    const now = inMotion();
    const touched = new Set([...moving.current, ...now]);
    moving.current = now;
    if (touched.size === 0) return;
    for (const i of touched) draw(items[i]!, i, pose(items[i]!, i));
    drawn();
  });
}

/**
 * Writes one instance per item: matrix, optional colour, and the per-instance metadata
 * the dev hook and the aim read, all in the same commit so they never disagree. Returns the
 * write, for a frame callback that has moved the instances itself to put them back.
 */
export function useInstances<T extends Placed>(
  mesh: RefObject<InstancedMesh | null>,
  items: readonly T[],
  options: {
    readonly colour?: (item: T) => string;
    readonly tag?: (mesh: InstancedMesh) => void;
    readonly lift?: number;
    readonly scale?: (item: T) => readonly [number, number, number];
    readonly pose?: PoseOf<T>;
  } = {},
): () => void {
  const { colour, tag, lift, scale, pose } = options;
  const draw = (it: T, i: number, at: Readonly<Pose> | undefined) => mesh.current?.setMatrixAt(i, placed(it, at, lift, scale?.(it)));
  const drawn = () => {
    const m = mesh.current;
    if (!m) return;
    m.instanceMatrix.needsUpdate = true;
    // Raycasts and frustum culling both test this sphere, so it must follow the instances.
    m.computeBoundingSphere();
  };
  const write = () => {
    const m = mesh.current;
    if (!m) return;
    items.forEach((it, i) => {
      draw(it, i, pose?.(it, i));
      if (colour) m.setColorAt(i, tint.set(colour(it)));
    });
    m.count = items.length;
    // Drawing no instances still resolves the material, and an untinted mesh would flip a tinted one.
    m.visible = items.length > 0;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    drawn();
    tag?.(m);
  };
  useLayoutEffect(write);
  useMoving(items, pose, draw, drawn);
  return write;
}
