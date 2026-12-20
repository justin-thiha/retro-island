import { Fragment, Suspense, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { BufferAttribute, BufferGeometry, Color, Object3D, Path, PlaneGeometry, Quaternion, Shape, ShapeGeometry, Vector3, type InstancedMesh } from 'three';
import { inkOnly, noInk } from '../look/InkHull';
import { KitInstances, place } from '../look/KitInstances';
import { LOOK, PALETTE, type PaletteRole } from '../look/palette';
import { toonMaterial } from '../look/toon';
import { WHIRLPOOL } from '../whirlpool';
import type { Ground } from './ground';
import { HORIZON_ISLANDS } from './height';
import { STOPS } from './stops';
import type { Cloud, IslandScatter, Tree } from './island';
import { ShedMesh } from './Shed';

const SIZE = 280;
const SEGMENTS = 140;
const CLOUD_WRAP = 320;

/** look.json terrainBands, first match wins. */
function band(y: number, normalY: number, x: number, z: number): PaletteRole {
  if (y < -1.3) return 'shallows';
  if (y < 0.25) return 'wetSand';
  if (y < 0.9) return 'sand';
  if (y > 31) return 'snow';
  if (normalY < 0.74 && y > 7) return 'cliff';
  if (y > 19) return 'alpine';
  const k = Math.sin(x * 0.7) * Math.cos(z * 0.9);
  return k > 0.3 ? 'grassLow' : k > -0.3 ? 'grassMid' : 'grassHigh';
}

/** Flat shades an indexed heightfield and paints each triangle its terrain band. */
function paintedGeometry(indexed: BufferGeometry) {
  const g = indexed.toNonIndexed();
  indexed.dispose();
  g.computeVertexNormals();
  const pos = g.attributes.position!;
  const normal = g.attributes.normal!;
  const colours = new Float32Array(pos.count * 3);
  const c = new Color();
  for (let i = 0; i < pos.count; i += 3) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const role = band((pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3, normal.getY(i), x, z);
    c.set(PALETTE[role]);
    if (role !== 'shallows' && role !== 'snow') {
      c.offsetHSL(0, 0, (Math.sin(x * 1.7 + z * 2.3) * 0.5 + Math.sin(x * 0.31 - z * 0.47) * 0.5) * 0.035);
    }
    for (let j = 0; j < 3; j++) c.toArray(colours, (i + j) * 3);
  }
  g.setAttribute('color', new BufferAttribute(colours, 3));
  return g;
}

function terrainGeometry(ground: Ground) {
  const indexed = new PlaneGeometry(SIZE, SIZE, SEGMENTS, SEGMENTS);
  indexed.rotateX(-Math.PI / 2);
  const p = indexed.attributes.position!;
  for (let i = 0; i < p.count; i++) p.setY(i, ground.heightAt(p.getX(i), p.getZ(i)));
  return paintedGeometry(indexed);
}

const SEA_RADIUS = 700;

/** The sea disc with a hole where the whirlpool turns, so its funnel shows below the surface. */
function seaGeometry(): BufferGeometry {
  const shape = new Shape().absarc(0, 0, SEA_RADIUS, 0, Math.PI * 2, false);
  // The disc is laid flat by turning it -90 degrees about x, which sends shape y to world -z.
  shape.holes.push(new Path().absarc(WHIRLPOOL.x, -WHIRLPOOL.z, WHIRLPOOL.radius, 0, Math.PI * 2, true));
  return new ShapeGeometry(shape, 48);
}

const ISLAND_RINGS = 7;
const ISLAND_SPOKES = 18;
/** Rings run a little past each island's radius, so its skirt meets the sea floor out of sight. */
const ISLAND_SKIRT = 1.12;

/**
 * Every horizon island (look.json horizonIslands) as one coarse polar heightfield: a centre
 * vertex and rings of spokes, sampled from the same heightAt the player walks on.
 */
function horizonIslandsGeometry(ground: Ground): BufferGeometry {
  const positions: number[] = [];
  const index: number[] = [];
  for (const island of HORIZON_ISLANDS) {
    const base = positions.length / 3;
    const vertex = (x: number, z: number) => positions.push(x, ground.heightAt(x, z), z);
    vertex(island.x, island.z);
    for (let ring = 1; ring <= ISLAND_RINGS; ring++) {
      const r = (island.r * ISLAND_SKIRT * ring) / ISLAND_RINGS;
      for (let k = 0; k < ISLAND_SPOKES; k++) {
        // Alternate rings turn half a spoke, so the facets read as triangles, not a dartboard.
        const a = ((k + (ring % 2) * 0.5) / ISLAND_SPOKES) * Math.PI * 2;
        vertex(island.x + Math.cos(a) * r, island.z + Math.sin(a) * r);
      }
    }
    const at = (ring: number, k: number) => base + 1 + (ring - 1) * ISLAND_SPOKES + (((k % ISLAND_SPOKES) + ISLAND_SPOKES) % ISLAND_SPOKES);
    for (let k = 0; k < ISLAND_SPOKES; k++) index.push(base, at(1, k + 1), at(1, k));
    for (let ring = 1; ring < ISLAND_RINGS; ring++) {
      const shift = ring % 2; // the outer ring sits half a spoke behind or ahead
      for (let k = 0; k < ISLAND_SPOKES; k++) {
        const [i0, i1] = [at(ring, k), at(ring, k + 1)];
        const [o0, o1] = shift ? [at(ring + 1, k + 1), at(ring + 1, k + 2)] : [at(ring + 1, k), at(ring + 1, k + 1)];
        index.push(i0, i1, o0, i1, o1, o0);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  g.setIndex(index);
  return g;
}

/**
 * The terrain's ink stand-in: the same heightfield, indexed with smooth normals, so the
 * silhouette costs a sixth of the flat-shaded mesh's vertices and inks no fold lines.
 */
function hullGeometry(ground: Ground) {
  const g = new PlaneGeometry(SIZE, SIZE, SEGMENTS, SEGMENTS);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) p.setY(i, ground.heightAt(p.getX(i), p.getZ(i)));
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}

/** Flat stones along the trail, each laid on the slope beneath it. */
// The trail ends at the fire; stones stop short of the ring, as in the station study.
const FIRE_CLEARANCE = 3.4;

function TrailStones({ ground }: { ground: Ground }) {
  const mesh = useRef<InstancedMesh>(null);
  const trail = useMemo(
    () => ground.trail.filter((p) => Math.hypot(p.x - STOPS.fire.x, p.z - STOPS.fire.z) > FIRE_CLEARANCE),
    [ground],
  );
  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const d = new Object3D();
    const up = new Vector3(0, 1, 0);
    const n = new Vector3();
    trail.forEach((p, i) => {
      const s = 0.8 + ((i * 37) % 10) / 25;
      const x = p.x + (i % 2 ? 0.5 : -0.5);
      const z = p.z;
      n.set(ground.heightAt(x - 0.5, z) - ground.heightAt(x + 0.5, z), 1, ground.heightAt(x, z - 0.5) - ground.heightAt(x, z + 0.5)).normalize();
      d.position.set(x, ground.heightAt(x, z) + 0.04, z);
      d.quaternion.setFromUnitVectors(up, n).multiply(new Quaternion().setFromAxisAngle(up, i));
      d.scale.set(0.8 * s, 0.3, 0.8 * s);
      d.updateMatrix();
      m.setMatrixAt(i, d.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [ground, trail]);
  return (
    <instancedMesh ref={mesh} args={[undefined, toonMaterial('path'), trail.length]} receiveShadow>
      <cylinderGeometry args={[1, 1, 1, 8]} />
    </instancedMesh>
  );
}

/**
 * The candy forest of look.json trees in four draws: per tree kind, the trunks, and the
 * crowns painted white and tinted per tree by an instance colour.
 */
function Scatter({ island }: { island: IslandScatter }) {
  const at = useMemo(() => {
    const trees = (kind: Tree['kind']) => {
      const list = island.trees.filter((t) => t.kind === kind);
      return { at: list.map((t) => place(t.x, t.y - 0.1, t.z, t.yaw, t.scale)), tints: list.map((t) => t.crown) };
    };
    return {
      round: trees('round'),
      pine: trees('pine'),
      rocks: island.rocks.map((r) => place(r.x, r.y - r.r * 0.3, r.z, r.yaw, [r.r * 1.9, r.r * 1.6, r.r * 1.8])),
      flowers: island.flowers.map((f) => place(f.x, f.y, f.z, f.yaw)),
    };
  }, [island]);
  return (
    <>
      {(['round', 'pine'] as const).map((kind) => (
        <Fragment key={kind}>
          <KitInstances piece={KIND_PIECE[kind]} at={at[kind].at} only={TRUNK} />
          <KitInstances piece={KIND_PIECE[kind]} at={at[kind].at} only={CROWN} recolour={WHITE_CROWN} tints={at[kind].tints} />
        </Fragment>
      ))}
      <KitInstances piece="rockRound" at={at.rocks} />
      <KitInstances piece="flower" at={at.flowers} castShadow={false} />
    </>
  );
}

const KIND_PIECE = { round: 'treeRound', pine: 'treePine' } as const;
const TRUNK = ['trunk'] as const;
const CROWN = ['foliage'] as const;
const WHITE_CROWN = { foliage: 'white' } as const;

/** The lab's clouds: lumpy white puffs that drift east and wrap round, all in one draw. */
function Clouds({ clouds }: { clouds: readonly Cloud[] }) {
  const mesh = useRef<InstancedMesh>(null);
  const puffs = useMemo(() => clouds.flatMap((c, i) => c.puffs.map((p) => ({ cloud: i, ...p }))), [clouds]);
  const drift = useRef(clouds.map((c) => c.x));
  const o = useMemo(() => new Object3D(), []);
  useFrame((_, dt) => {
    const m = mesh.current;
    if (!m) return;
    clouds.forEach((c, i) => {
      const x = drift.current[i]! + dt * c.speed;
      drift.current[i] = x > CLOUD_WRAP ? -CLOUD_WRAP : x;
    });
    puffs.forEach((p, i) => {
      const c = clouds[p.cloud]!;
      o.position.set(drift.current[p.cloud]! + p.x, c.y + p.y, c.z + p.z);
      o.scale.set(p.r, p.r * 0.7, p.r);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, toonMaterial('white', { emissive: 0.25 }), puffs.length]} frustumCulled={false}>
      <icosahedronGeometry args={[1, 1]} />
    </instancedMesh>
  );
}

export function Terrain({ ground, island }: { ground: Ground; island: IslandScatter }) {
  const geometry = useMemo(() => terrainGeometry(ground), [ground]);
  const hull = useMemo(() => hullGeometry(ground), [ground]);
  const sea = useMemo(seaGeometry, []);
  const horizon = useMemo(() => {
    const indexed = horizonIslandsGeometry(ground);
    const ink = indexed.clone();
    ink.computeVertexNormals();
    return { painted: paintedGeometry(indexed), ink };
  }, [ground]);
  return (
    <>
      <mesh geometry={geometry} material={toonMaterial('white', { vertexColors: true })} receiveShadow onUpdate={noInk} />
      <mesh geometry={hull} onUpdate={inkOnly} />
      <mesh name="horizon-islands" geometry={horizon.painted} material={toonMaterial('white', { vertexColors: true })} receiveShadow onUpdate={noInk} />
      <mesh geometry={horizon.ink} onUpdate={inkOnly} />
      <mesh rotation-x={-Math.PI / 2} geometry={sea} material={toonMaterial('sea', { opacity: LOOK.sea.opacity })} receiveShadow onUpdate={noInk} />
      <TrailStones ground={ground} />
      <ShedMesh shed={island.shed} />
      <Suspense fallback={null}>
        <Scatter island={island} />
      </Suspense>
      <Clouds clouds={island.clouds} />
    </>
  );
}
