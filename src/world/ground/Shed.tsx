import { useMemo } from 'react';
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, Matrix4 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import look from '../../../art/island/look.json';
import { PALETTE, type PaletteRole } from '../look/palette';
import { toonMaterial } from '../look/toon';
import type { Shed } from './island';

const S = look.shed;
const role = (r: string) => new Color(PALETTE[r as PaletteRole]);

/** Paints a flat-shaded piece one colour and bakes its placement into it. */
function painted(g: BufferGeometry, colour: Color, at: Matrix4): BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g;
  flat.deleteAttribute('uv');
  const c = new Float32Array(flat.attributes.position!.count * 3);
  for (let i = 0; i < c.length; i += 3) colour.toArray(c, i);
  flat.setAttribute('color', new BufferAttribute(c, 3));
  flat.applyMatrix4(at);
  flat.computeVertexNormals();
  return flat;
}

/** A gable prism along x: the triangle's base spans z = -d/2..d/2 at y = 0 and peaks at height h. */
function gable(w: number, d: number, h: number): BufferGeometry {
  const [x0, x1, z0, z1] = [-w / 2, w / 2, -d / 2, d / 2];
  // prettier-ignore
  const p = [
    x1, 0, z1,  x1, 0, z0,  x1, h, 0,
    x0, 0, z0,  x0, 0, z1,  x0, h, 0,
  ];
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  return g;
}

/** A sloped roof board from the eave (z = side * half) up to the ridge (z = 0). */
function roofBoard(w: number, half: number, rise: number, side: 1 | -1): { g: BufferGeometry; at: Matrix4 } {
  const len = Math.hypot(half, rise);
  const tilt = Math.atan2(rise, half);
  const at = new Matrix4()
    .makeTranslation(0, rise / 2, (side * half) / 2)
    .multiply(new Matrix4().makeRotationX(side * tilt))
    .multiply(new Matrix4().makeTranslation(0, 0.06, 0));
  return { g: new BoxGeometry(w, 0.12, len), at };
}

function shedGeometry(shed: Shed): BufferGeometry {
  const { width: w, depth: d, wall: h, ridge, overhang: o } = S;
  const footing = shed.floor - shed.base + 0.5;
  const t = (x: number, y: number, z: number) => new Matrix4().makeTranslation(x, y, z);
  const half = d / 2 + o;
  const rise = ridge * (half / (d / 2));
  const parts = [
    // The footing reaches half a metre below the lowest ground under it, so the slope never shows a gap.
    painted(new BoxGeometry(w + 0.3, footing, d + 0.3), role(S.footing), t(0, -footing / 2 + 0.08, 0)),
    painted(new BoxGeometry(w, h, d), role(S.walls), t(0, 0.08 + h / 2, 0)),
    painted(gable(w, d, ridge), role(S.walls), t(0, 0.08 + h, 0)),
    painted(new BoxGeometry(1, 1.7, 0.08), role(S.door), t(0, 0.08 + 0.85, d / 2 + 0.03)),
    painted(new BoxGeometry(0.08, 0.6, 0.7), role(S.trim), t(w / 2 + 0.03, 0.08 + h * 0.62, 0)),
    painted(new BoxGeometry(w + 2 * o, 0.18, 0.18), role(S.trim), t(0, 0.08 + h + ridge + 0.09, 0)),
    ...([1, -1] as const).map((side) => {
      const { g, at } = roofBoard(w + 2 * o, half, rise, side);
      return painted(g, role(S.roof), t(0, 0.08 + h - (rise * o) / half, 0).multiply(at));
    }),
  ];
  const g = mergeGeometries(parts)!;
  g.applyMatrix4(new Matrix4().makeRotationY(shed.yaw));
  return g;
}

/** The shed from look.json: one vertex-coloured draw, inked and shadowed like any prop. */
export function ShedMesh({ shed }: { shed: Shed }) {
  const geometry = useMemo(() => shedGeometry(shed), [shed]);
  return (
    <mesh
      name="shed"
      geometry={geometry}
      position={[shed.x, shed.floor, shed.z]}
      material={toonMaterial('white', { vertexColors: true })}
      castShadow
      receiveShadow
    />
  );
}
