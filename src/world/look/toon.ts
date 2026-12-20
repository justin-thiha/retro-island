// One material system for the island: every surface is a MeshToonMaterial on the same
// two-step ramp, coloured by a palette role. Materials are cached, so meshes that share a
// role share a material and the renderer switches state less.

import { DataTexture, DoubleSide, FrontSide, MeshToonMaterial, NearestFilter, RGBAFormat } from 'three';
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
  readonly vertexColors?: boolean;
  readonly doubleSided?: boolean;
  /** Glows at its own colour: flames and embers. */
  readonly emissive?: number;
  /** Translucent: water. */
  readonly opacity?: number;
}

const cache = new Map<string, MeshToonMaterial>();

export function toonMaterial(paint: Paint, opts: ToonOptions = {}): MeshToonMaterial {
  const key = `${paint}|${JSON.stringify(opts)}`;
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
  cache.set(key, m);
  return m;
}
