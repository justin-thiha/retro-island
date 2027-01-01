// One material system for the island: every surface is a MeshToonMaterial on the same
// two-step ramp, coloured by a palette role. Materials are cached, so meshes of one kind that
// share a role share a material and the renderer switches state less.

import { DataTexture, DoubleSide, FrontSide, MeshToonMaterial, NearestFilter, RGBAFormat } from 'three';
import type { MeshKind } from './meshKind';
import { LOOK, PALETTE, type PaletteRole } from './palette';

function gradientTexture(texels: readonly number[]): DataTexture {
  const data = new Uint8Array(texels.length * 4);
  texels.forEach((v, i) => data.set([v, v, v, 255], i * 4));
  const t = new DataTexture(data, texels.length, 1, RGBAFormat);
  t.minFilter = NearestFilter;
  t.magFilter = NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

export const GRADIENT = gradientTexture(LOOK.shading.gradientMap);

export type Paint = PaletteRole | 'white';

export interface ToonOptions {
  /** The kind of mesh that draws it, plain unless said. */
  readonly kind?: MeshKind;
  readonly vertexColors?: boolean;
  readonly doubleSided?: boolean;
  /** Glows at its own colour: flames and embers. */
  readonly emissive?: number;
  /** Translucent: water. */
  readonly opacity?: number;
  /**
   * Casts from its sunlit faces: open ground. three.js casts from back faces by default, which on
   * a heightfield are the slopes facing away from the sun, so they stripe with their own shadow.
   */
  readonly castsFromFront?: boolean;
}

const cache = new Map<string, MeshToonMaterial>();

export function toonMaterial(paint: Paint, { kind = 'plain', ...opts }: ToonOptions = {}): MeshToonMaterial {
  const key = `${paint}|${kind}|${JSON.stringify(opts)}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const colour = paint === 'white' ? '#ffffff' : PALETTE[paint];
  const side = opts.doubleSided ? DoubleSide : FrontSide;
  const m = new MeshToonMaterial({ color: colour, gradientMap: GRADIENT, vertexColors: opts.vertexColors ?? false, side });
  if (opts.emissive !== undefined) {
    m.emissive.set(colour);
    m.emissiveIntensity = opts.emissive;
  }
  if (opts.opacity !== undefined) {
    m.transparent = true;
    m.opacity = opts.opacity;
  }
  if (opts.castsFromFront) m.shadowSide = FrontSide;
  cache.set(key, m);
  return m;
}
