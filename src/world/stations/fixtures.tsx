// The station fixtures in the island look (art/island/look.json `stations`). The
// placements they read stay in layout.ts.

import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { BoxGeometry, CylinderGeometry, ExtrudeGeometry, Shape, Vector2, type InstancedMesh, type Mesh } from 'three';
import { markInteractableInstances } from '../aim';
import type { Ground } from '../ground/ground';
import look from '../../../art/island/look.json';
import { STOPS } from '../ground/stops';
import { place } from '../look/KitInstances';
import { noInk } from '../look/InkHull';
import { DEPTH } from '../look/meshKind';
import type { PaletteRole } from '../look/palette';
import type { Prop } from '../look/scenery';
import { archShape, paintedParts } from '../look/shapes';
import { toonMaterial } from '../look/toon';
import { motionKey } from '../motion/diff';
import { poseOf } from '../motion/playing';
import { CAVE, MOUTH_AHEAD, ridgeBenches } from './cave';
import { CardCubes, DraftBlocks, FaceDownBlocks } from './CardBlocks';
import { cubePainter } from './cubeColour';
import { capacityFor, useInstances } from './instances';
import { flags, gatherBlocks, lanterns, type CardBlock, type Flag } from './layout';
import { MonolithLabels } from './Monoliths';
import type { StationProps } from './registry';
import { coverPadProp } from './TallyCover';
import { clothScale } from './unfurl';

const flipping = (b: CardBlock) => poseOf(motionKey('flip', b.card));

/** The monoliths' names, face-down blocks for unrevealed cards and readable blocks for loose revealed ones. */
export function Meadow({ view, ground, crystal }: StationProps) {
  const { faceDown, drafts, revealed } = useMemo(() => gatherBlocks(view, ground.heightAt), [view, ground]);
  const home = useMemo(() => revealed.filter((b) => !crystal.away.has(b.card)), [revealed, crystal.away]);
  const paint = useMemo(() => cubePainter(view), [view]);
  return (
    <>
      <MonolithLabels format={view.format} ground={ground} />
      <FaceDownBlocks blocks={faceDown} format={view.format} />
      <DraftBlocks blocks={drafts} format={view.format} paint={paint} />
      <CardCubes name="cards-loose" blocks={home} format={view.format} paint={paint} pose={flipping} />
    </>
  );
}

/** The dark arched mouth you can walk up to, set into the cave's rock beside the trail (look.json). */
export function caveMouthProp(ground: Ground): Prop {
  const { yaw } = CAVE;
  const [x, z] = [CAVE.x + Math.sin(yaw) * MOUTH_AHEAD, CAVE.z + Math.cos(yaw) * MOUTH_AHEAD];
  return { shape: paintedParts([[new ExtrudeGeometry(archShape(1.2, 1.2), { depth: 0.3, bevelEnabled: false }), 'cave']]), at: [place(x, ground.heightAt(x, z) - 0.05, z, yaw)] };
}

/** Log benches round the ridge for the discussion, the cave's rock and the tally cover's pad. */
export const ridgeProps = (ground: Ground): Prop[] => [
  { shape: 'log', at: ridgeBenches().map((b) => place(b.x, ground.heightAt(b.x, b.z) - 0.2, b.z, b.yaw)) },
  { shape: 'rockRound', at: [place(CAVE.x, ground.heightAt(CAVE.x, CAVE.z) - 0.6, CAVE.z, CAVE.yaw, CAVE.scale)] },
  coverPadProp(ground),
];

// The cloth hangs to one side of its pole.
const CLOTH = new BoxGeometry(1.1, 0.7, 0.06).translate(0.55, 0.2, 0);

const TRY = look.stations.summit.experimentCloth;
const NOTCHED_CLOTH = paintedParts([
  [
    new ExtrudeGeometry(new Shape(TRY.outline.map(([x, y]) => new Vector2(x, y))), { depth: TRY.depth, bevelEnabled: false }).translate(0, 0, -TRY.depth / 2),
    TRY.roles.cloth as PaletteRole,
  ],
  [new BoxGeometry(TRY.stripe.width, TRY.stripe.height, TRY.stripe.depth).translate(TRY.stripe.x, 0, 0), TRY.roles.stripe as PaletteRole],
]);

const LANTERN = look.stations.summit.lantern;
const tubes = (list: readonly number[][], role: string) =>
  list.map(([top, bottom, height, y]) => [new CylinderGeometry(top, bottom, height, LANTERN.sides).translate(0, y!, 0), role as PaletteRole] as const);
const LANTERN_STONE = paintedParts([
  ...tubes(LANTERN.stone, LANTERN.roles.stone),
  ...Array.from({ length: LANTERN.sides }, (_, i) => {
    const { r, y, width, height } = LANTERN.bars;
    return [new BoxGeometry(width, height, width).translate(0, y, r).rotateY((i / LANTERN.sides) * Math.PI * 2), LANTERN.roles.bars as PaletteRole] as const;
  }),
]);
const LANTERN_LIGHT = paintedParts(tubes(LANTERN.light, LANTERN.roles.light));
const PAINTED_INSTANCES = toonMaterial('white', { vertexColors: true, kind: 'instanced' });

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

/** The summit's stone cairn. */
export function cairnProp(ground: Ground): Prop {
  const [x, z] = [STOPS.summit.x + CAIRN_AT[0], STOPS.summit.z + CAIRN_AT[1]];
  const y = ground.heightAt(x, z);
  return { shape: 'rockRound', at: CAIRN.map(([dx, dy, yaw, s]) => place(x + dx, y + dy - 0.15, z, yaw, [s, s * 0.9, s])) };
}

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

const planting = (f: Flag) => poseOf(motionKey('unfurl', f.action));
const clothOf = (f: Flag) => clothScale(f.furled ? 0 : (planting(f)?.open ?? 1));

/** The facilitator's compass, a flag per action or experiment, rolled while it is a draft, and a lantern per planted insight. */
export function Summit({ view, ground }: StationProps) {
  const all = useMemo(() => flags(view, ground.heightAt), [view, ground]);
  const doing = useMemo(() => all.filter((f) => f.kind === 'action'), [all]);
  const trying = useMemo(() => all.filter((f) => f.kind === 'experiment'), [all]);
  const learned = useMemo(() => lanterns(view, ground.heightAt), [view, ground]);
  const poles = useRef<InstancedMesh>(null);
  const cloths = useRef<InstancedMesh>(null);
  const notched = useRef<InstancedMesh>(null);
  const stones = useRef<InstancedMesh>(null);
  const lights = useRef<InstancedMesh>(null);
  // Every part names its outcome's ActionId, so any of them aims at it for the hover preview.
  const tag = (of: readonly { action: string }[]) => (m: InstancedMesh) => markInteractableInstances(m, 'flag', of.map((f) => f.action));
  useInstances(poles, all, { lift: 1.3, tag: tag(all), pose: planting });
  useInstances(cloths, doing, { lift: 2.15, tag: tag(doing), scale: clothOf, pose: planting });
  useInstances(notched, trying, { lift: TRY.height, tag: tag(trying), scale: clothOf, pose: planting });
  useInstances(stones, learned, { tag: tag(learned) });
  useInstances(lights, learned);
  const capacity = capacityFor(all.length);
  const lit = capacityFor(learned.length);
  const { x: sx, z: sz } = STOPS.summit;
  const [px, pz] = [sx + COMPASS_AT[0], sz + COMPASS_AT[1]];
  return (
    <>
      <Compass at={[px, ground.heightAt(px, pz), pz]} />
      <instancedMesh key={`p${capacity}`} ref={poles} name="flags" args={[undefined, toonMaterial('wood', { kind: 'instanced' }), capacity]} count={0} customDepthMaterial={DEPTH.instanced} castShadow>
        <cylinderGeometry args={[0.06, 0.08, 2.6, 6]} />
      </instancedMesh>
      <group dispose={null}>
        <instancedMesh key={`c${capacity}`} ref={cloths} name="action-cloths" args={[CLOTH, toonMaterial('flag', { kind: 'instanced' }), capacity]} count={0} customDepthMaterial={DEPTH.instanced} castShadow />
        <instancedMesh key={`e${capacity}`} ref={notched} name="experiment-cloths" args={[NOTCHED_CLOTH, PAINTED_INSTANCES, capacity]} count={0} customDepthMaterial={DEPTH.instanced} castShadow />
        <instancedMesh key={`l${lit}`} ref={stones} name="lanterns" args={[LANTERN_STONE, PAINTED_INSTANCES, lit]} count={0} customDepthMaterial={DEPTH.instanced} castShadow />
        <instancedMesh key={`g${lit}`} ref={lights} args={[LANTERN_LIGHT, toonMaterial('flame', { emissive: 1, kind: 'instanced' }), lit]} count={0} onUpdate={noInk} />
      </group>
    </>
  );
}
