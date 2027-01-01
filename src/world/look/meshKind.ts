// three.js resolves a material's program again whenever it draws a mesh of another kind than
// the last one, so every material, its shadow twin included, serves meshes of one kind.

import { MeshDepthMaterial, type InstancedMesh, type Layers, type Material, type Mesh, type Object3D, type SkinnedMesh } from 'three';

/** `tinted` is instanced with instance colours. */
export type MeshKind = 'plain' | 'instanced' | 'tinted' | 'skinned';

// react-three-fiber disposes everything an unmounting mesh points at, which would drop the
// depth program the other meshes of that kind still cast with.
class SharedDepthMaterial extends MeshDepthMaterial {
  override dispose(): void {}
}

/** The customDepthMaterial for casters of each kind. Plain casters keep three's own. */
export const DEPTH: Readonly<Record<Exclude<MeshKind, 'plain'>, MeshDepthMaterial>> = {
  instanced: new SharedDepthMaterial(),
  tinted: new SharedDepthMaterial(),
  skinned: new SharedDepthMaterial(),
};

export function kindOf(mesh: Mesh): MeshKind {
  if ((mesh as SkinnedMesh).isSkinnedMesh) return 'skinned';
  if (!(mesh as InstancedMesh).isInstancedMesh) return 'plain';
  return (mesh as InstancedMesh).instanceColor ? 'tinted' : 'instanced';
}

/**
 * How many materials the visible meshes on these layers share across kinds, shadow casting
 * included. Anything above 0 costs the main thread every frame.
 */
export function mixedMaterials(scene: Object3D, layers: Layers): number {
  const defaultDepth = {};
  const kinds = new Map<Material | typeof defaultDepth, Set<MeshKind>>();
  const note = (material: Material | typeof defaultDepth, kind: MeshKind) => {
    kinds.set(material, (kinds.get(material) ?? new Set()).add(kind));
  };
  scene.traverseVisible((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || !mesh.layers.test(layers)) return;
    const kind = kindOf(mesh);
    for (const m of [mesh.material].flat()) note(m, kind);
    if (mesh.castShadow) note(mesh.customDepthMaterial ?? defaultDepth, kind);
  });
  return [...kinds.values()].filter((k) => k.size > 1).length;
}
