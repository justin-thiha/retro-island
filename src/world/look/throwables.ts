// The beach ball, the paper plane and the crate of planes (T70), ported from the look-dev lab
// (art/island/lab.html buildBall, buildPlane, buildCrate). Every number and role is look.json's.

import { BoxGeometry, BufferGeometry, Float32BufferAttribute, SphereGeometry, Vector3 } from 'three';
import look from '../../../art/island/look.json';
import type { PaletteRole } from './palette';
import { paintedParts, type PartPaint } from './shapes';

const { ball, plane, pile } = look.throwables;
type Part = readonly [BufferGeometry, PartPaint];
type Corner = readonly [number, number, number];

/** Equal panels round the y axis with a cap over each pole, centred on its origin. */
export function beachBall(): BufferGeometry {
  const r = ball.diameter / 2;
  const wide = (Math.PI * 2) / ball.panels.length;
  const cap = (rx: number) => new SphereGeometry(r * 1.025, 20, 3, 0, Math.PI * 2, 0, ball.capAngle).rotateX(rx);
  return paintedParts([
    ...ball.panels.map((role, i): Part => [new SphereGeometry(r, 4, 20, i * wide, wide), role as PaletteRole]),
    [cap(0), ball.caps as PaletteRole],
    [cap(Math.PI), ball.caps as PaletteRole],
  ]);
}

/** A folded sheet: one triangle with a little thickness, closed so the ink hull works on it. */
function sheet(a: Corner, b: Corner, c: Corner): BufferGeometry {
  const [A, B, C] = [new Vector3(...a), new Vector3(...b), new Vector3(...c)];
  const n = B.clone().sub(A).cross(C.clone().sub(A)).setLength(plane.thickness / 2);
  const up = [A, B, C].map((v) => v.clone().add(n)) as [Vector3, Vector3, Vector3];
  const dn = [A, B, C].map((v) => v.clone().sub(n)) as [Vector3, Vector3, Vector3];
  const tri = [...up, dn[0], dn[2], dn[1]];
  for (const [i, j] of [[0, 1], [1, 2], [2, 0]] as const) tri.push(dn[i], dn[j], up[j], dn[i], up[j], up[i]);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(tri.flatMap((v) => v.toArray()), 3));
  g.computeVertexNormals();
  return g;
}

/** Two wings, a keel below and a stripe along the fold, the nose along +z. */
export function paperPlane(): BufferGeometry {
  const l = plane.length / 2;
  const w = plane.span / 2;
  const t = plane.thickness;
  const body = plane.body as PaletteRole;
  const accent = plane.accent as PaletteRole;
  return paintedParts([
    [sheet([0, 0, l], [0, 0, -l], [0, -plane.keel, -l]), accent],
    ...[-1, 1].flatMap((s): Part[] => [
      [sheet([0, 0, l], [s * w, plane.dihedral, -l], [s * 0.012, 0, -l]), body],
      [sheet([0, t, l * 0.94], [s * plane.stripe, t + 0.02, -l * 1.02], [0, t, -l * 1.02]), accent],
    ]),
  ]);
}

/** The open crate, standing on y = 0. Its planes are instances of their own (planeHome). */
export function planeCrate(): BufferGeometry {
  const w = plane.span * 2 + 0.24;
  const d = pile.gap * (pile.planes / 2 - 1) + plane.keel + 0.24;
  const box = (sx: number, sy: number, sz: number, x: number, y: number, z: number): Part => [new BoxGeometry(sx, sy, sz).translate(x, y, z), pile.wood as PaletteRole];
  return paintedParts([
    ...[0.1, 0.3].flatMap((y) =>
      [-1, 1].flatMap((s) => [box(w + 0.06, 0.16, 0.05, 0, y, (s * d) / 2), box(0.05, 0.16, d, (s * w) / 2, y, 0)]),
    ),
    box(w, 0.05, d, 0, 0.04, 0),
    ...[-1, 1].flatMap((x) => [-1, 1].map((z) => box(0.1, pile.height, 0.1, (x * w) / 2, pile.height / 2, (z * d) / 2))),
  ]);
}
