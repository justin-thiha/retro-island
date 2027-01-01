import { BoxGeometry, Color, InstancedMesh, Layers, Mesh, MeshBasicMaterial, Scene } from 'three';
import { describe, expect, test } from 'vitest';
import { DEPTH, mixedMaterials } from './meshKind';
import { toonMaterial } from './toon';

const BOX = new BoxGeometry();
const layers = new Layers();

function instanced(material: MeshBasicMaterial | ReturnType<typeof toonMaterial>, tinted = false) {
  const m = new InstancedMesh(BOX, material, 1);
  if (tinted) m.setColorAt(0, new Color());
  return m;
}

describe('toonMaterial', () => {
  test('meshes of one kind share a paint, and each other kind gets its own', () => {
    expect(toonMaterial('rock', { kind: 'instanced' })).toBe(toonMaterial('rock', { kind: 'instanced' }));
    expect(toonMaterial('rock', { kind: 'plain' })).toBe(toonMaterial('rock'));
    expect(new Set([toonMaterial('rock'), toonMaterial('rock', { kind: 'instanced' }), toonMaterial('rock', { kind: 'tinted' })]).size).toBe(3);
  });
});

describe('mixedMaterials', () => {
  test('counts a material drawn by two kinds of visible mesh', () => {
    const shared = new MeshBasicMaterial();
    const scene = new Scene().add(new Mesh(BOX, shared), instanced(shared));
    expect(mixedMaterials(scene, layers)).toBe(1);
    scene.children[1]!.visible = false;
    expect(mixedMaterials(scene, layers)).toBe(0);
  });

  test('instances with and without colours are different kinds', () => {
    const shared = new MeshBasicMaterial();
    expect(mixedMaterials(new Scene().add(instanced(shared), instanced(shared, true)), layers)).toBe(1);
  });

  test('counts the default depth material until instanced casters bring their own', () => {
    const plain = new Mesh(BOX, new MeshBasicMaterial());
    const many = instanced(new MeshBasicMaterial());
    plain.castShadow = many.castShadow = true;
    const scene = new Scene().add(plain, many);
    expect(mixedMaterials(scene, layers)).toBe(1);
    many.customDepthMaterial = DEPTH.instanced;
    expect(mixedMaterials(scene, layers)).toBe(0);
  });
});
