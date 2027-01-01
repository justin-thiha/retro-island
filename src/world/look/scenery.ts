// Bakes fixed props into one geometry. Everything that never moves, casts and takes shadow and is
// inked shares one material, so the whole island's worth of it is a single draw a pass (issue 133).

import { Color, type BufferGeometry, type Matrix4 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { KitId } from './kit';
import { PALETTE, type PaletteRole } from './palette';

export interface Prop {
  /** A kit piece, or a shape painted in its vertices (`paintedParts`). */
  readonly shape: KitId | BufferGeometry;
  readonly at: readonly Matrix4[];
  /** A palette role per placement, painted over the shape's white parts. */
  readonly tints?: readonly PaletteRole[];
}

/** One painted shape stood in one place, as its own geometry. */
function stand(shape: BufferGeometry, at: Matrix4, tint: Color | null): BufferGeometry {
  const g = shape.clone().applyMatrix4(at);
  const colour = g.getAttribute('color');
  if (tint) {
    for (let i = 0; i < colour.count; i++) {
      if (colour.getX(i) === 1 && colour.getY(i) === 1 && colour.getZ(i) === 1) colour.setXYZ(i, tint.r, tint.g, tint.b);
    }
  }
  // Kit pieces are indexed and the procedural shapes are not: a merge takes only one sort.
  if (!g.index) g.setIndex(Array.from({ length: colour.count }, (_, i) => i));
  return g;
}

export function bakeProps(props: readonly Prop[], kit: Readonly<Partial<Record<KitId, BufferGeometry>>>): BufferGeometry {
  return mergeGeometries(
    props.flatMap(({ shape, at, tints }) => {
      const source = typeof shape === 'string' ? kit[shape] : shape;
      if (!source) throw new Error(`no kit piece ${String(shape)} to bake`);
      return at.map((matrix, i) => stand(source, matrix, tints ? new Color(PALETTE[tints[i]!]) : null));
    }),
  )!;
}
