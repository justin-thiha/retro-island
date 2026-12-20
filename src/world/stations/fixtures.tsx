// The station fixtures in the island look (art/island/look.json `stations`). The
// placements they read stay in layout.ts.

import { Suspense, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { BoxGeometry, Color, CylinderGeometry, ExtrudeGeometry, type InstancedMesh, type Mesh } from 'three';
import { markInteractableInstances } from '../aim';
import type { Ground } from '../ground/ground';
import { STOPS } from '../ground/stops';
import { KitInstances, place } from '../look/KitInstances';
import { COLUMN_ROLE, PALETTE } from '../look/palette';
import { archShape, paintedParts, roundedBox } from '../look/shapes';
import { toonMaterial } from '../look/toon';
import { CAVE, MOUTH_AHEAD, ridgeBenches } from './cave';
import { CardCubes, DraftBlocks, FaceDownBlocks } from './CardBlocks';
import { cubePainter } from './cubeColour';
import { capacityFor, useInstances } from './instances';
import { flags, gatherBlocks, MONOLITHS } from './layout';
import type { StationProps } from './registry';

// The lab's monolith (2.4 by 5.4 by 1.3) scaled by 1.5, the ratio of the layout's spacing
// to the lab's; layout heights are drawn at half, keeping their differences.
const MONOLITH_WIDTH = 3.6;
const MONOLITH_DEPTH = 2;
const MONOLITH_HEIGHT = 8;
const HEIGHT_SHARE = 0.5;
const MONOLITH_GEOMETRY = roundedBox(MONOLITH_WIDTH, MONOLITH_HEIGHT, MONOLITH_DEPTH, 0.7);

/** The three monoliths in one draw, each in its column's colour. */
function Monoliths({ ground }: { ground: Ground }) {
  const mesh = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const c = new Color();
    MONOLITHS.forEach((mono, i) => {
      m.setMatrixAt(i, place(mono.x, ground.heightAt(mono.x, mono.z) + (mono.height * HEIGHT_SHARE) / 2 - 0.4, mono.z, mono.yaw, [1, (mono.height * HEIGHT_SHARE) / MONOLITH_HEIGHT, 1]));
      m.setColorAt(i, c.set(PALETTE[COLUMN_ROLE[mono.column]]));
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
  }, [ground]);
  return <instancedMesh ref={mesh} args={[MONOLITH_GEOMETRY, toonMaterial('white'), MONOLITHS.length]} castShadow receiveShadow />;
}

/** The three column monoliths on rock plinths, face-down blocks for unrevealed cards and readable blocks for loose revealed ones. */
export function Meadow({ view, ground, crystal }: StationProps) {
  const { faceDown, drafts, revealed } = useMemo(() => gatherBlocks(view, ground.heightAt), [view, ground]);
  const home = useMemo(() => revealed.filter((b) => !crystal.away.has(b.card)), [revealed, crystal.away]);
  const paint = useMemo(() => cubePainter(view), [view]);
  const plinths = useMemo(
    () => MONOLITHS.map((m) => place(m.x, ground.heightAt(m.x, m.z) - 0.3, m.z, m.yaw, [MONOLITH_WIDTH * 1.2, 2.4, MONOLITH_DEPTH * 1.8])),
    [ground],
  );
  return (
    <>
      <Monoliths ground={ground} />
      <Suspense fallback={null}>
        <KitInstances piece="rockLow" at={plinths} />
      </Suspense>
      <FaceDownBlocks blocks={faceDown} />
      <DraftBlocks blocks={drafts} paint={paint} />
      <CardCubes name="cards-loose" blocks={home} paint={paint} />
    </>
  );
}

/** A worn floor of path stone where the towers will stand. */
export function StackingGround({ ground }: StationProps) {
  const { x, z, r } = STOPS.stack;
  return (
    <mesh position={[x, ground.heightAt(x, z), z]} material={toonMaterial('path')} receiveShadow>
      <cylinderGeometry args={[r * 0.6, r * 0.6, 0.12, 24]} />
    </mesh>
  );
}

/** The cave: a big rock with a dark arched mouth you can walk up to, beside the trail (look.json). */
function Cave({ ground }: { ground: Ground }) {
  const { x, z, yaw, scale } = CAVE;
  const y = ground.heightAt(x, z);
  const rock = useMemo(() => [place(x, y - 0.6, z, yaw, scale)], [x, y, z, yaw, scale]);
  const mouth = useMemo(() => new ExtrudeGeometry(archShape(1.2, 1.2), { depth: 0.3, bevelEnabled: false }), []);
  const [mx, mz] = [x + Math.sin(yaw) * MOUTH_AHEAD, z + Math.cos(yaw) * MOUTH_AHEAD];
  return (
    <>
      <KitInstances piece="rockRound" at={rock} />
      <mesh geometry={mouth} material={toonMaterial('cave')} position={[mx, ground.heightAt(mx, mz) - 0.05, mz]} rotation={[0, yaw, 0]} />
    </>
  );
}

/** Log benches round the ridge for the discussion, and the cave. */
export function Ridge({ ground }: StationProps) {
  const benches = useMemo(() => ridgeBenches().map((b) => place(b.x, ground.heightAt(b.x, b.z) - 0.2, b.z, b.yaw)), [ground]);
  return (
    <Suspense fallback={null}>
      <KitInstances piece="log" at={benches} />
      <Cave ground={ground} />
    </Suspense>
  );
}

// The cloth hangs to one side of its pole.
const CLOTH = new BoxGeometry(1.1, 0.7, 0.06).translate(0.55, 0.2, 0);

// Players arrive at the summit's centre and flags ring it from 3 m out, so the cairn and
// the compass stand 6 m away, beyond the summit and to one side of the trail's end.
const CAIRN_AT = [3.6, -4.8] as const;
const COMPASS_AT = [-4.8, -3.6] as const;

const CAIRN: readonly [number, number, number, number][] = [
  [0, 0, 0, 1.7],
  [0.12, 0.6, 0.7, 1.3],
  [-0.06, 1.1, 1.5, 0.95],
  [0.05, 1.5, 2.3, 0.6],
];

const COMPASS = paintedParts([
  [new CylinderGeometry(0.8, 0.95, 1.2, 8).translate(0, 0.6, 0), 'rock'],
  [new CylinderGeometry(0.7, 0.7, 0.1, 20).translate(0, 1.25, 0), 'card'],
]);

/** The facilitator's compass on a rock plinth, its needle turning. */
function Compass({ at }: { at: [number, number, number] }) {
  const needle = useRef<Mesh>(null);
  useFrame((_, dt) => {
    if (needle.current) needle.current.rotation.y += dt * 0.7;
  });
  return (
    <group position={at}>
      <mesh geometry={COMPASS} material={toonMaterial('white', { vertexColors: true })} castShadow />
      <mesh ref={needle} position={[0, 1.33, 0]} material={toonMaterial('improve')}>
        <boxGeometry args={[1.1, 0.05, 0.12]} />
      </mesh>
    </group>
  );
}

/** A stone cairn, the facilitator's compass, and one flag per planted action. */
export function Summit({ view, ground }: StationProps) {
  const planted = useMemo(() => flags(view, ground.heightAt), [view, ground]);
  const poles = useRef<InstancedMesh>(null);
  const cloths = useRef<InstancedMesh>(null);
  // Pole and cloth both name the flag's ActionId, so either one aims at it for T48's preview.
  const tag = (m: InstancedMesh) => markInteractableInstances(m, 'flag', planted.map((f) => f.action));
  useInstances(poles, planted, { lift: 1.3, tag });
  useInstances(cloths, planted, { lift: 2.15, tag });
  const capacity = capacityFor(planted.length);
  const { x: sx, z: sz } = STOPS.summit;
  const [cx, cz] = [sx + CAIRN_AT[0], sz + CAIRN_AT[1]];
  const cy = ground.heightAt(cx, cz);
  const cairn = useMemo(() => CAIRN.map(([dx, dy, yaw, s]) => place(cx + dx, cy + dy - 0.15, cz, yaw, [s, s * 0.9, s])), [cx, cy, cz]);
  const [px, pz] = [sx + COMPASS_AT[0], sz + COMPASS_AT[1]];
  return (
    <>
      <Suspense fallback={null}>
        <KitInstances piece="rockRound" at={cairn} />
      </Suspense>
      <Compass at={[px, ground.heightAt(px, pz), pz]} />
      <instancedMesh key={`p${capacity}`} ref={poles} args={[undefined, toonMaterial('wood'), capacity]} count={0} castShadow>
        <cylinderGeometry args={[0.06, 0.08, 2.6, 6]} />
      </instancedMesh>
      <instancedMesh key={`c${capacity}`} ref={cloths} name="flags" args={[CLOTH, toonMaterial('flag'), capacity]} count={0} castShadow />
    </>
  );
}
