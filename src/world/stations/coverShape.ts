// The tally cover (T71), built and broken as buildCover() in art/motion/fx-lab.html does, with the lab's own
// seeds, so it cracks along the lines in art/motion/renders/tally-cover.png.

import { BufferGeometry, Color, Float32BufferAttribute, Uint16BufferAttribute, Vector3, type Bone } from 'three';
import fx from '../../../art/motion/fx.json';
import { lerp, rng, roleColour } from '../fx/burst';
import { bounceOf, positionAt, type Bounce, type Flight } from '../fx/pool';

const T = fx.tallyCover;
const PROFILE = T.profile as unknown as readonly (readonly [number, number, string])[];
const FREEZE_MS = fx.effects.tallyBreak.freezeMs;
/** When the last chunk has shrunk away, after the break. */
export const BROKEN_MS = FREEZE_MS + T.chunkLifeMs;
/** Where a chunk lands, above the cover's foot. */
const CHUNK_FLOOR = 0.15;
const TAU = Math.PI * 2;
const UP = new Vector3(0, 1, 0);

/** Three corners of the lathe, and the colour role they are painted. */
interface Face {
  readonly at: readonly [Vector3, Vector3, Vector3];
  readonly role: string;
}

const cross = ([a, b, c]: Face['at']) => b.clone().sub(a).cross(c.clone().sub(a));
const keyOf = (v: Vector3) => v.toArray().map((x) => x.toFixed(4)).join();

function lathe(): Face[] {
  const n = T.sides;
  const rows = PROFILE.map(([r, y], j) =>
    Array.from({ length: n }, (_, i) => {
      const a = ((i + (j % 2) * 0.5) / n) * TAU;
      return new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    }),
  );
  return PROFILE.slice(0, -1)
    .flatMap(([, , role], j) =>
      rows[j]!.flatMap((a, i): Face[] => {
        const next = (i + 1) % n;
        const b = rows[j]![next]!;
        const c = rows[j + 1]![i]!;
        const d = rows[j + 1]![next]!;
        // The rows are offset by half a side in turn, so each strip splits along its own diagonal.
        return j % 2 === 0 ? [{ at: [a, c, b], role }, { at: [b, c, d], role }] : [{ at: [a, c, d], role }, { at: [a, d, b], role }];
      }),
    )
    .filter((f) => cross(f.at).length() > 1e-5);
}

/** A low ring, a middle ring and a crown. Each face goes to the chunk whose seed is nearest. */
function chunkSeeds(): Vector3[] {
  const r = rng(T.seed);
  const top = PROFILE.at(-1)![1];
  const crown = Math.max(2, Math.round(T.chunks * 0.28));
  const low = Math.ceil((T.chunks - crown) * 0.55);
  const rings = [
    [low, 0.18, 1.6, 0],
    [T.chunks - crown - low, 0.55, 1.4, 0.5],
    [crown, 0.9, 0.6, 0.2],
  ] as const;
  return rings.flatMap(([n, height, radius, turn]) =>
    Array.from({ length: n }, (_, i) => {
      const a = ((i + turn + (r() - 0.5) * 0.35) / n) * TAU;
      return new Vector3(Math.cos(a) * radius, top * (height + (r() - 0.5) * 0.08), Math.sin(a) * radius);
    }),
  );
}

/** Triangles as they are written, one bone each. */
class Triangles {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly colour: number[] = [];
  private readonly bone: number[] = [];

  add(at: Face['at'], normals: Face['at'], colour: Color, bone = 0): void {
    at.forEach((v, i) => {
      this.position.push(...v.toArray());
      this.normal.push(...normals[i]!.toArray());
      this.colour.push(colour.r, colour.g, colour.b);
      this.bone.push(bone);
    });
  }

  geometry(skinned: boolean): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.normal, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.colour, 3));
    if (skinned) {
      g.setAttribute('skinIndex', new Uint16BufferAttribute(this.bone.flatMap((b) => [b, 0, 0, 0]), 4));
      g.setAttribute('skinWeight', new Float32BufferAttribute(this.bone.flatMap(() => [1, 0, 0, 0]), 4));
    }
    return g;
  }
}

interface Chunk extends Flight {
  readonly centre: Vector3;
  readonly bounce: Bounce;
  readonly axis: Vector3;
  /** Radians a second. */
  readonly spin: number;
}

/** Each leaves outwards from the middle, and upwards. */
function launch(centres: readonly Vector3[]): Chunk[] {
  const r = rng(T.seed + 50);
  const middle = PROFILE.at(-1)![1] * 0.45;
  return centres.map((centre) => {
    const velocity = new Vector3(centre.x, (centre.y - middle) * 0.35, centre.z).normalize().multiplyScalar(lerp(T.launch[0]!, T.launch[1]!, r()));
    velocity.addScaledVector(UP, T.lift * (0.7 + r() * 0.6));
    const axis = new Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
    const spin = T.spin * (0.6 + r() * 0.8);
    const flight: Flight = { position: centre.clone().multiplyScalar(1 + T.crackOpen), velocity, drag: T.drag, gravity: T.gravity, floor: CHUNK_FLOOR, life: T.chunkLifeMs / 1000 };
    return { ...flight, centre, axis, spin, bounce: bounceOf(flight, { hit: 0, rest: 0, from: new Vector3(), velocity: new Vector3() }) };
  });
}

export interface TallyCover {
  /** Standing, in one piece. */
  readonly whole: BufferGeometry;
  /** Cracked: the chunks' outer faces, the same faces `thickness` inwards and walls along the cracks, one bone a chunk. */
  readonly cracked: BufferGeometry;
  readonly chunks: readonly Chunk[];
}

export function buildTallyCover(): TallyCover {
  const faces = lathe();
  const smooth = new Map<string, Vector3>();
  for (const f of faces) {
    const n = cross(f.at);
    for (const v of f.at) smooth.set(keyOf(v), (smooth.get(keyOf(v)) ?? new Vector3()).add(n));
  }
  for (const n of smooth.values()) n.normalize();

  const seeds = chunkSeeds();
  const parts: Face[][] = seeds.map(() => []);
  for (const f of faces) {
    const middle = f.at[0].clone().add(f.at[1]).add(f.at[2]).divideScalar(3);
    const reach = seeds.map((s) => middle.distanceTo(s));
    parts[reach.indexOf(Math.min(...reach))]!.push(f);
  }

  const whole = new Triangles();
  const cracked = new Triangles();
  const inner = roleColour(T.inner);
  const centres = parts
    .filter((part) => part.length > 0)
    .map((part, bone) => {
      const middle = new Vector3();
      // The edges only one of the chunk's faces has: its cracks and the cover's rim.
      const edges = new Map<string, readonly [Vector3, Vector3, Vector3, Vector3]>();
      for (const { at, role } of part) {
        const normals = at.map((v) => smooth.get(keyOf(v))!) as unknown as Face['at'];
        const colour = roleColour(role);
        whole.add(at, normals, colour);
        cracked.add(at, normals, colour, bone);
        const inside = at.map((v, i) => v.clone().addScaledVector(normals[i]!, -T.thickness)) as unknown as Face['at'];
        const back = cross(at).normalize().negate();
        cracked.add([inside[0], inside[2], inside[1]], [back, back, back], inner, bone);
        at.forEach((v, i) => {
          middle.add(v);
          const j = (i + 1) % 3;
          const [from, to] = [keyOf(v), keyOf(at[j]!)];
          if (!edges.delete(`${to}|${from}`)) edges.set(`${from}|${to}`, [v, at[j]!, inside[i]!, inside[j]!]);
        });
      }
      for (const [a, b, ia, ib] of edges.values()) {
        const n = cross([a, ia, b]).normalize();
        cracked.add([a, ia, b], [n, n, n], inner, bone);
        cracked.add([b, ia, ib], [n, n, n], inner, bone);
      }
      return middle.divideScalar(part.length * 3);
    });
  return { whole: whole.geometry(false), cracked: cracked.geometry(true), chunks: launch(centres) };
}

/** Puts each chunk's bone where it is `ms` after the break: held just apart for the freeze, then flying and shrinking away. */
export function poseChunks(chunks: readonly Chunk[], bones: readonly Bone[], ms: number): void {
  const flown = Math.max(0, ms - FREEZE_MS);
  const gone = Math.min(1, Math.max(0, (flown - (T.chunkLifeMs - T.shrinkMs)) / T.shrinkMs));
  chunks.forEach((chunk, i) => {
    const bone = bones[i]!;
    positionAt(chunk, chunk.bounce, flown / 1000, bone.position);
    bone.quaternion.setFromAxisAngle(chunk.axis, (chunk.spin * flown) / 1000);
    bone.scale.setScalar(Math.max(0.0001, 1 - gone ** 2));
  });
}
