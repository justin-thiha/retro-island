// The CC0 kit pieces the island uses (sources in art/LICENSES.md). Every kit material is
// remapped to a palette role, never kept at the kit's own colour, and each piece is merged
// to one vertex-coloured geometry so an instanced piece costs one draw call.

import { assetUrl } from '../../app/config';
import { useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import { BufferAttribute, BufferGeometry, Color, Matrix4, type Mesh, type Material } from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PALETTE } from './palette';
import type { Paint } from './toon';

export type KitId =
  | 'treeRound'
  | 'treePine'
  | 'rockRound'
  | 'rockLow'
  | 'flower'
  | 'fireStones'
  | 'fireLogs'
  | 'log';

interface KitPiece {
  readonly file: string;
  /** Kit material name to palette role. */
  readonly paint: Readonly<Record<string, Paint>>;
  /** Metres per kit unit on each axis. */
  readonly scale: readonly [number, number, number];
}

export const KIT: Readonly<Record<KitId, KitPiece>> = {
  treeRound: { file: 'tree_fat', paint: { woodBark: 'trunk', leafsGreen: 'foliage' }, scale: [4.4, 4.0, 4.4] },
  treePine: { file: 'tree_pineTallA', paint: { woodBarkDark: 'trunk', leafsDark: 'foliage' }, scale: [6.5, 3.1, 6.5] },
  rockRound: { file: 'stone_largeD', paint: { stone: 'rock', _defaultMat: 'rock' }, scale: [1, 1, 1] },
  rockLow: { file: 'stone_largeF', paint: { stone: 'rock', _defaultMat: 'rock' }, scale: [1, 1, 1] },
  flower: { file: 'flower_redA', paint: { grass: 'foliage', colorRed: 'flag' }, scale: [2.4, 2.4, 2.4] },
  fireStones: { file: 'campfire_stones', paint: { stone: 'rock' }, scale: [6, 6, 6] },
  fireLogs: { file: 'campfire_logs', paint: { wood: 'wood', woodDark: 'trunk' }, scale: [5, 7, 5] },
  log: { file: 'log_large', paint: { woodBark: 'wood', woodInner: 'path' }, scale: [3.2, 1.6, 1.6] },
};

export const kitUrl = (id: KitId) => assetUrl(`models/kit/${KIT[id].file}.glb`);

/** Repaints one role of a piece, as a darker crown or a coloured sign board; 'white' leaves it for an instance colour. */
export type Recolour = Readonly<Partial<Record<Paint, Paint>>>;

// Meshopt stores positions quantised; transforming them in place would clamp, so each
// part is copied to plain floats before the piece's scale is baked in.
function floatGeometry(mesh: Mesh, bake: Matrix4, colour: Color): BufferGeometry {
  const src = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
  const out = new BufferGeometry();
  for (const name of ['position', 'normal'] as const) {
    const a = src.getAttribute(name);
    const f = new Float32Array(a.count * 3);
    for (let i = 0; i < a.count; i++) f.set([a.getX(i), a.getY(i), a.getZ(i)], i * 3);
    out.setAttribute(name, new BufferAttribute(f, 3));
  }
  const c = new Float32Array(src.getAttribute('position').count * 3);
  for (let i = 0; i < c.length; i += 3) colour.toArray(c, i);
  out.setAttribute('color', new BufferAttribute(c, 3));
  out.applyMatrix4(bake.clone().multiply(mesh.matrixWorld));
  return out;
}

/**
 * The piece as one geometry in metres, standing on y = 0, each part's palette colour baked
 * into its vertices, so every placement of a piece is a single draw call.
 */
export function useKit(id: KitId, recolour: Recolour = {}, only: readonly Paint[] | null = null): BufferGeometry {
  const gltf = useGLTF(kitUrl(id), false, true);
  const key = JSON.stringify(recolour);
  const keep = only?.join('|') ?? null;
  return useMemo(() => {
    const repaint = JSON.parse(key) as Recolour;
    const piece = KIT[id];
    const bake = new Matrix4().makeScale(...piece.scale);
    const parts: BufferGeometry[] = [];
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const name = (mesh.material as Material).name;
      const paint = piece.paint[name];
      if (!paint) throw new Error(`kit ${piece.file} has unmapped material ${name}`);
      if (keep !== null && !keep.split('|').includes(paint)) return;
      const role = repaint[paint] ?? paint;
      parts.push(floatGeometry(mesh, bake, new Color(role === 'white' ? '#ffffff' : PALETTE[role])));
    });
    // Indexed, so each shared corner is shaded once: the scatter draws thousands of them.
    return mergeVertices(mergeGeometries(parts)!);
  }, [gltf, id, key, keep]);
}

export function preloadKit(): void {
  for (const id of Object.keys(KIT) as KitId[]) useGLTF.preload(kitUrl(id), false, true);
}
