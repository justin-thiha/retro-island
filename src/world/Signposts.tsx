import { useLayoutEffect, useMemo, useRef } from 'react';
import { BoxGeometry, ExtrudeGeometry, Matrix4, Shape, type BufferGeometry, type InstancedMesh } from 'three';
import type { PrevId, PrevStatus } from '../retro/types';
import { markInteractableInstances } from './aim';
import { STOPS } from './ground/stops';
import { place } from './look/KitInstances';
import type { PaletteRole } from './look/palette';
import { paintedParts } from './look/shapes';
import { toonMaterial } from './look/toon';
import { signLayout } from './signLayout';
import type { StationProps } from './stations/registry';

const BOARD: Record<PrevStatus['kind'], PaletteRole> = {
  open: 'card',
  done: 'card',
  carried: 'wentWell',
  rescoped: 'question',
};

function arrow(): Shape {
  const s = new Shape();
  s.moveTo(-0.7, -0.22);
  s.lineTo(0.55, -0.22);
  s.lineTo(0.8, 0);
  s.lineTo(0.55, 0.22);
  s.lineTo(-0.7, 0.22);
  s.lineTo(-0.7, -0.22);
  return s;
}

const signs = new Map<PaletteRole, BufferGeometry>();

/** The lab's signpost: a wooden post with two arrow boards, one each way. */
function signGeometry(board: PaletteRole): BufferGeometry {
  const hit = signs.get(board);
  if (hit) return hit;
  const front = new ExtrudeGeometry(arrow(), { depth: 0.08, bevelEnabled: false }).translate(0.15, 1.95, 0.05);
  const back = new ExtrudeGeometry(arrow(), { depth: 0.08, bevelEnabled: false }).applyMatrix4(place(-0.1, 1.45, -0.13, Math.PI, 0.8));
  const g = paintedParts([
    [new BoxGeometry(0.18, 2.4, 0.18).translate(0, 1.2, 0), 'wood'],
    [front, board],
    [back, board],
  ]);
  signs.set(board, g);
  return g;
}

interface Post {
  readonly id: PrevId;
  readonly matrix: Matrix4;
}

/** One draw per board colour. Each instance is an interactable named by its PrevId, for T48's preview. */
function Posts({ board, at }: { board: PaletteRole; at: readonly Post[] }) {
  const mesh = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    at.forEach((post, i) => m.setMatrixAt(i, post.matrix));
    m.count = at.length;
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
    markInteractableInstances(m, 'signpost', at.map((post) => post.id));
    // The middle of the post, for the dev hook: the shape's box centre falls just beside the post.
    m.userData.aimAt = [0, 1.2, 0];
  }, [at]);
  return <instancedMesh key={at.length} ref={mesh} args={[signGeometry(board), toonMaterial('white', { vertexColors: true }), at.length]} castShadow receiveShadow />;
}

/** One signpost per previous action at the signs stop, knocked flat once done. Carried and re-scoped boards take a colour. */
export function Signposts({ view, ground }: StationProps) {
  const previous = view.previous;
  const spots = useMemo(() => signLayout(previous.length), [previous.length]);
  const { x: cx, z: cz } = STOPS.signs;
  const posts = useMemo(() => {
    const byBoard = new Map<PaletteRole, Post[]>();
    previous.forEach((p, i) => {
      const spot = spots[i]!;
      const x = cx + spot.x;
      const z = cz + spot.z;
      const flat = p.status.kind === 'done';
      const board = BOARD[p.status.kind];
      const matrix = place(x, ground.heightAt(x, z) + (flat ? 0.12 : 0), z, spot.ry, 1, [flat ? -Math.PI / 2 : 0, 0]);
      byBoard.set(board, [...(byBoard.get(board) ?? []), { id: p.id, matrix }]);
    });
    return [...byBoard];
  }, [previous, spots, cx, cz, ground]);
  return (
    <group>
      {posts.map(([board, at]) => (
        <Posts key={board} board={board} at={at} />
      ))}
    </group>
  );
}
