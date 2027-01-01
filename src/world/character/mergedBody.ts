import {
  BufferGeometry,
  Float32BufferAttribute,
  Matrix4,
  Mesh,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Uint32BufferAttribute,
  Vector3,
  type Color,
  type MeshToonMaterial,
  type Object3D,
} from 'three';
import { tintMaterial } from './arms';
import { INK_ONLY, NO_INK } from '../look/InkHull';
import { DEPTH } from '../look/meshKind';

export type Paint = 'Tint' | 'Roof' | 'Door' | 'Trim' | 'Glass';

/**
 * The one index's runs, in order. Every draw is a single stretch of it: the lids lead, so the roof
 * and the ink take them in or leave them out by where they start, and what casts a shadow is
 * together, roof to chimney cap.
 */
const RUNS = ['lids', 'roof', 'tint', 'cap', 'trim', 'door', 'glass'] as const;
type Run = (typeof RUNS)[number];

const RUN_OF: Readonly<Record<Paint, Run>> = { Roof: 'roof', Tint: 'tint', Trim: 'trim', Door: 'door', Glass: 'glass' };

type Stretch = readonly [first: Run, last: Run];
/** Every opaque paint, in the vertices' colours. */
const PAINTED: Stretch = ['roof', 'door'];
const PANES: Stretch = ['glass', 'glass'];
// The face stands under 5 cm proud of the front wall, less than a shadow texel, so the house's shadow keeps its shape without it.
const SHADOW: Stretch = ['roof', 'cap'];
const INK: Stretch = ['roof', 'glass'];

/** Opaque, so drawing the bodies together changes no pixel and keeps their shader bound. */
const BODIES_LAST = 1;

export interface MergedBody {
  /** The blinds draw, and are inked, only while this is set. */
  lidsShown: boolean;
  /** Paints every part this share of the way to one colour. 0 is its own paint again. */
  tint(towards: Color, share: number): void;
  /** Frees the GPU's copy; drawing it again uploads it again. */
  dispose(): void;
}

/**
 * Takes a skinned mesh's quantised vertices to where they stand at rest, by its root joint. The
 * blinds' joints would not do: they rest rolled up, away from the pose they were bound in.
 */
const restOf = ({ skeleton, bindMatrix }: SkinnedMesh) => new Matrix4().multiplyMatrices(skeleton.bones[0]!.matrixWorld, skeleton.boneInverses[0]!).multiply(bindMatrix);

const paintOf = (mesh: Mesh) => (mesh.material as { name: string }).name as Paint;

/**
 * Replaces every mesh under a posed-at-rest house-head clone with one geometry on one skeleton:
 * the opaque paints in one mesh, baked into its vertices' colours, the panes in another because they glow in a
 * daydream, the shadow drawn once from the first and the ink once from a stand-in. Vertices and normals are the model's own, so it draws what the separate meshes drew. The one
 * difference is the chimney, now skinned like the walls: as a jump squashes the body, its normals lean up to
 * 2.4 degrees from where a plain mesh's would.
 * `shown` picks the meshes this preset wears; the rest are dropped.
 */
export function mergeBody(root: Object3D, shown: (mesh: Mesh) => 'body' | 'chimney' | 'lids' | null, colours: Readonly<Record<Paint, Color>>, glass: MeshToonMaterial): MergedBody {
  // Made after the glass, so the panes still draw first where the trim meets them.
  const painted = tintMaterial('#ffffff');
  painted.vertexColors = true;
  // The panes' vertices are white: this only keeps both materials on one shader.
  glass.vertexColors = true;
  root.updateMatrixWorld(true);
  const meshes = root.getObjectsByProperty('isMesh', true) as Mesh[];
  const model = meshes.find((m) => m instanceof SkinnedMesh) as SkinnedMesh;
  const { bones } = model.skeleton;
  const inverses = model.skeleton.boneInverses.map((b) => b.clone().multiply(model.bindMatrix).multiply(restOf(model).invert()).multiply(root.matrixWorld));
  const head = bones.findIndex((b) => b.userData.name === 'head');

  const position: number[] = [];
  const normal: number[] = [];
  const colour: number[] = [];
  const skinIndex: number[] = [];
  const skinWeight: number[] = [];
  const runs: Record<Run, number[]> = { lids: [], roof: [], tint: [], cap: [], trim: [], door: [], glass: [] };
  const toRoot = new Matrix4();
  const fromWorld = root.matrixWorld.clone().invert();
  const v = new Vector3();

  for (const mesh of meshes) {
    const part = shown(mesh);
    const paint = paintOf(mesh);
    if (!(paint in RUN_OF)) throw new Error(`house-head.glb mesh ${mesh.name} has an unknown material`);
    if (part) {
      const skin = mesh instanceof SkinnedMesh ? mesh : null;
      toRoot.multiplyMatrices(fromWorld, skin ? restOf(skin) : mesh.matrixWorld);
      const g = mesh.geometry;
      const pos = g.getAttribute('position');
      const nor = g.getAttribute('normal');
      const joints = g.getAttribute('skinIndex');
      const weights = g.getAttribute('skinWeight');
      const base = position.length / 3;
      for (let i = 0; i < pos.count; i++) {
        position.push(...v.fromBufferAttribute(pos, i).applyMatrix4(toRoot).toArray());
        normal.push(...v.fromBufferAttribute(nor, i).transformDirection(toRoot).toArray());
        colour.push(...colours[paint].toArray());
        if (skin) {
          skinIndex.push(...[joints.getX(i), joints.getY(i), joints.getZ(i), joints.getW(i)].map((j) => bones.indexOf(skin.skeleton.bones[j]!)));
          skinWeight.push(weights.getX(i), weights.getY(i), weights.getZ(i), weights.getW(i));
        } else {
          skinIndex.push(head, 0, 0, 0);
          skinWeight.push(1, 0, 0, 0);
        }
      }
      const run = runs[part === 'lids' ? 'lids' : part === 'chimney' && paint === 'Trim' ? 'cap' : RUN_OF[paint]];
      const index = g.index!;
      for (let k = 0; k < index.count; k++) run.push(base + index.getX(k));
    }
    mesh.removeFromParent();
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colour, 3));
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(skinWeight, 4));
  geometry.setIndex(new Uint32BufferAttribute(RUNS.flatMap((r) => runs[r]), 1));

  const starts = {} as Record<Run, number>;
  const ends = {} as Record<Run, number>;
  let at = 0;
  for (const r of RUNS) {
    starts[r] = at;
    at += runs[r].length;
    ends[r] = at;
  }

  const skeleton = new Skeleton(bones, inverses);
  const paint = geometry.getAttribute('color');
  const glassColour = glass.color.clone();
  let tinted = 0;
  const body: MergedBody = {
    lidsShown: false,
    tint(towards, share) {
      if (share === tinted) return;
      tinted = share;
      const to = towards.toArray();
      for (let i = 0; i < colour.length; i++) paint.array[i] = colour[i]! + (to[i % 3]! - colour[i]!) * share;
      paint.needsUpdate = true;
      glass.color.copy(glassColour).lerp(towards, share);
    },
    dispose() {
      geometry.dispose();
      skeleton.dispose();
      painted.dispose();
    },
  };
  // three reads the draw range after these hooks run, so the draws can share the one geometry.
  const draw = ([first, last]: Stretch, withLids = false) => () => {
    const start = withLids && body.lidsShown ? starts.lids : starts[first];
    geometry.setDrawRange(start, ends[last] - start);
  };

  const add = (name: string, material: MeshToonMaterial, layer: number, onBeforeRender: () => void) => {
    const mesh = new SkinnedMesh(geometry, material);
    mesh.name = name;
    mesh.bind(skeleton, new Matrix4());
    mesh.layers.set(layer);
    mesh.renderOrder = BODIES_LAST;
    mesh.onBeforeRender = onBeforeRender;
    root.add(mesh);
    return mesh;
  };
  const all = add('Painted', painted, NO_INK, draw(PAINTED, true));
  all.castShadow = true;
  all.customDepthMaterial = DEPTH.skinned;
  all.onBeforeShadow = draw(SHADOW);
  add('Glass', glass, NO_INK, draw(PANES));
  add('Ink', painted, INK_ONLY, draw(INK, true));
  return body;
}
