import { describe, expect, test } from 'vitest';
import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene } from 'three';
import {
  castAim,
  createAimRaycaster,
  interactableOf,
  markInteractable,
  markInteractableInstances,
  pickAim,
  REACH,
  type AimHit,
} from './aim';
import { sameAim } from './aimTarget';

const eye = { x: 0, y: 1.5, z: 0 };
const at = (id: string, z: number, x = 0): AimHit => ({ kind: 'probe', id, point: { x, y: 1.5, z } });

describe('pickAim', () => {
  test('the nearest hit within reach wins, whatever order the hits arrive in', () => {
    expect(pickAim([at('far', -3.5), at('near', -2)], eye, REACH)).toEqual({ kind: 'probe', id: 'near', distance: 2 });
  });

  test('a hit beyond the 4 m reach is ignored, and reach is inclusive', () => {
    expect(pickAim([at('six', -6)], eye, REACH)).toBeNull();
    expect(pickAim([at('edge', -4)], eye, REACH)?.id).toBe('edge');
    expect(pickAim([at('six', -6), at('three', -3)], eye, REACH)?.id).toBe('three');
  });

  test('distance is measured from the given origin, not from the camera', () => {
    const orbitEye = { x: 0, y: 1.5, z: -10 };
    expect(pickAim([at('ahead', -12)], orbitEye, REACH)).toEqual({ kind: 'probe', id: 'ahead', distance: 2 });
    expect(pickAim([at('behind', -3)], orbitEye, REACH)).toBeNull();
  });

  test('no hits means no aim', () => {
    expect(pickAim([], eye, REACH)).toBeNull();
  });
});

describe('interactableOf', () => {
  test('reads kind and id from the object or its nearest tagged ancestor', () => {
    const group = new Group();
    const child = new Mesh();
    group.add(child);
    markInteractable(group, { kind: 'probe', id: 'p1' });
    expect(interactableOf(child)).toEqual({ kind: 'probe', id: 'p1' });
  });

  test('a marked object stays visible to the default camera layer', () => {
    const m = new Mesh();
    markInteractable(m, { kind: 'probe', id: 'p' });
    expect(m.layers.test(new PerspectiveCamera().layers)).toBe(true);
  });

  test('ignores unknown kinds and non-string ids', () => {
    const m = new Mesh();
    m.userData = { kind: 'dragon', id: 'x' };
    expect(interactableOf(m)).toBeNull();
    m.userData = { kind: 'probe', id: 7 };
    expect(interactableOf(m)).toBeNull();
  });
});

test('sameAim ignores distance changes under 0.05 so the store is not written every frame', () => {
  const a = { kind: 'probe' as const, id: 'p', distance: 2.7 };
  expect(sameAim(a, { ...a, distance: 2.71 })).toBe(true);
  expect(sameAim(a, { ...a, distance: 2.8 })).toBe(false);
  expect(sameAim(a, { ...a, id: 'q' })).toBe(false);
  expect(sameAim(null, null)).toBe(true);
  expect(sameAim(a, null)).toBe(false);
});

describe('castAim through a real scene', () => {
  function scene(...boxes: { id: string; z: number; tagged?: boolean }[]) {
    const s = new Scene();
    for (const { id, z, tagged = true } of boxes) {
      const box = new Mesh(new BoxGeometry(0.6, 0.6, 0.6));
      box.position.set(0, 1.5, z);
      if (tagged) markInteractable(box, { kind: 'probe', id });
      s.add(box);
    }
    s.updateMatrixWorld(true);
    return s;
  }
  const camera = new PerspectiveCamera(75, 16 / 9, 0.15, 800);
  camera.position.set(0, 1.5, 0);
  camera.updateMatrixWorld(true);

  test('aims at the near box only, at its front face', () => {
    const aim = castAim(createAimRaycaster(), camera, scene({ id: 'probe-3', z: -3 }, { id: 'probe-6', z: -6 }), eye);
    expect(aim?.id).toBe('probe-3');
    expect(aim?.distance).toBeCloseTo(2.7, 6);
  });

  test('a box alone at 6 m is out of reach', () => {
    expect(castAim(createAimRaycaster(), camera, scene({ id: 'probe-6', z: -6 }), eye)).toBeNull();
  });

  test('objects off the interactable layer never block or count', () => {
    const s = scene({ id: 'wall', z: -1, tagged: false }, { id: 'probe-3', z: -3 });
    expect(castAim(createAimRaycaster(), camera, s, eye)?.id).toBe('probe-3');
  });
});

describe('castAim through an instanced mesh', () => {
  const camera = new PerspectiveCamera(75, 16 / 9, 0.15, 800);
  camera.position.set(0, 1.5, 0);
  camera.updateMatrixWorld(true);

  /** One mesh, one instance per [x, z]; ids name the instances in order. */
  function cubes(spots: readonly (readonly [number, number])[], ids: readonly string[], count = spots.length) {
    const mesh = new InstancedMesh(new BoxGeometry(0.6, 0.6, 0.6), new MeshBasicMaterial(), spots.length);
    spots.forEach(([x, z], i) => mesh.setMatrixAt(i, new Matrix4().makeTranslation(x, 1.5, z)));
    mesh.count = count;
    mesh.computeBoundingSphere();
    markInteractableInstances(mesh, 'card', ids);
    const s = new Scene();
    s.add(mesh);
    s.updateMatrixWorld(true);
    return s;
  }

  test('the aim names the instance under the crosshair, not the mesh', () => {
    const s = cubes([[2, -3], [0, -3], [0, -2]], ['card-left', 'card-far', 'card-near']);
    expect(castAim(createAimRaycaster(), camera, s, eye)).toMatchObject({ kind: 'card', id: 'card-near' });
  });

  test('instances beyond the live count are not hit', () => {
    const s = cubes([[0, -3], [0, -2]], ['card-far', 'card-near'], 1);
    expect(castAim(createAimRaycaster(), camera, s, eye)?.id).toBe('card-far');
  });

  test('an instance with no id is not an interactable', () => {
    const s = cubes([[0, -2]], []);
    expect(castAim(createAimRaycaster(), camera, s, eye)).toBeNull();
  });

  test('flag and signpost instances aim like cards, each named by its own id', () => {
    for (const kind of ['flag', 'signpost'] as const) {
      const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial(), 2);
      markInteractableInstances(mesh, kind, [`${kind}-0`, `${kind}-1`]);
      expect(interactableOf(mesh, 1)).toEqual({ kind, id: `${kind}-1` });
    }
  });

  test('an id on an instanced ancestor never names a child mesh', () => {
    const parent = new Group();
    markInteractableInstances(parent, 'card', ['card-a']);
    const child = new Mesh();
    parent.add(child);
    expect(interactableOf(child, 0)).toBeNull();
  });
});
