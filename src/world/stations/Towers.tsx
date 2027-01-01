import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CylinderGeometry, Euler, Matrix4, Quaternion, Vector3, type BufferGeometry, type Group, type InstancedMesh } from 'three';
import type { PlayerView } from '../../retro/project';
import type { CardId, ThemeId } from '../../retro/types';
import { sincePlayed, type Beats, type Played } from '../fx/useBeats';
import { pebbleLands } from '../fx/impact';
import type { Ground } from '../ground/ground';
import { markInteractableInstances } from '../aim';
import { Flame } from '../look/Flame';
import { DEPTH } from '../look/meshKind';
import type { PaletteRole } from '../look/palette';
import { paintedParts } from '../look/shapes';
import { toonMaterial } from '../look/toon';
import { motionKey } from '../motion/diff';
import { poseOf, REST } from '../motion/playing';
import { CardCubes } from './CardBlocks';
import { cubePainter } from './cubeColour';
import { capacityFor, useInstances, type PoseOf } from './instances';
import { BLOCK_STEP, BLOCK_TURN, brazier, burnFraction, PAD_RADIUS, PEBBLE_RADIUS, pebbles, towers, type CardBlock, type Pebble, type Tower } from './layout';
import { fallenMs, landsMs, pebbleLift, stackOrder, wholeMs } from './pebbleFall';

const POSE = new Matrix4();

function Pads({ built }: { built: readonly Tower[] }) {
  const mesh = useRef<InstancedMesh>(null);
  const bases = useMemo(() => built.map((t) => t.base), [built]);
  useInstances(mesh, bases, { lift: 0.1, tag: (m) => markInteractableInstances(m, 'tower', built.map((t) => t.theme)) });
  const capacity = capacityFor(built.length);
  return (
    <instancedMesh key={capacity} ref={mesh} name="tower-pads" args={[undefined, toonMaterial('path', { kind: 'instanced' }), capacity]} count={0} receiveShadow>
      <cylinderGeometry args={[PAD_RADIUS - 0.1, PAD_RADIUS, 0.2, 10]} />
    </instancedMesh>
  );
}

/** All pebbles are one mesh. A close seen live drops them onto every tower; anyone who comes later finds them there. */
function Pebbles({ list, beats }: { list: readonly Pebble[]; beats: Beats }) {
  const mesh = useRef<InstancedMesh>(null);
  const landed = useRef<Played | null>(null);
  const seen = useRef(Infinity);
  const { nth, tallest } = useMemo(() => stackOrder(list), [list]);
  const keys = useMemo(() => list.map((p, i) => motionKey('settle', p.theme, nth[i]!)), [list, nth]);
  const rest = useInstances(mesh, list, { tag: (m) => (m.userData = { ...m.userData, themes: list.map((p) => p.theme) }), pose: (_, i) => poseOf(keys[i]!) });

  useFrame(() => {
    const m = mesh.current;
    const played = beats.current.votes;
    if (!m || !played || played === landed.current) return;
    const since = wholeMs(sincePlayed(played)!);
    const before = Math.min(seen.current, since);
    seen.current = since;
    const down = new Map<ThemeId, { readonly pebble: Pebble; readonly ms: number }>();
    list.forEach((pebble, i) => {
      const ms = landsMs(nth[i]!, tallest);
      if (ms > before && ms <= since) down.set(pebble.theme, { pebble, ms });
    });
    for (const [theme, { pebble, ms }] of down) pebbleLands(theme, { x: pebble.x, z: pebble.z, ground: pebble.y - PEBBLE_RADIUS }, played.at * 1000 + ms);
    // The bounds are the settled stacks'.
    m.frustumCulled = since >= fallenMs(tallest);
    if (m.frustumCulled) {
      landed.current = played;
      return rest();
    }
    list.forEach((p, i) => {
      const lift = pebbleLift(nth[i]!, tallest, since);
      m.setMatrixAt(i, lift === null ? POSE.makeScale(0, 0, 0) : POSE.makeTranslation(p.x, p.y + lift, p.z));
    });
    m.instanceMatrix.needsUpdate = true;
  });

  const capacity = capacityFor(list.length);
  return (
    <instancedMesh key={capacity} ref={mesh} name="pebbles" args={[undefined, toonMaterial('card', { kind: 'instanced' }), capacity]} count={0} customDepthMaterial={DEPTH.instanced} castShadow>
      <icosahedronGeometry args={[0.3, 0]} />
    </instancedMesh>
  );
}

const BOWL_TOP = 1.75;
const BRAZIER = paintedParts([
  ...[0, 1, 2].map((k): [BufferGeometry, PaletteRole] => {
    const a = (k * Math.PI * 2) / 3;
    const leg = new CylinderGeometry(0.08, 0.08, 1.6, 6).applyMatrix4(
      new Matrix4().compose(new Vector3(Math.cos(a) * 0.5, 0.75, Math.sin(a) * 0.5), new Quaternion().setFromEuler(new Euler(-Math.sin(a) * 0.25, 0, Math.cos(a) * 0.25)), new Vector3(1, 1, 1)),
    );
    return [leg, 'wood'];
  }),
  [new CylinderGeometry(0.95, 0.55, 0.5, 10).translate(0, BOWL_TOP - 0.25, 0), 'rock'],
]);

/** A brazier on three wooden legs; its flame burns down with the topic's timebox, read from the clock every frame. */
function Brazier({ view, built }: { view: PlayerView; built: readonly Tower[] }) {
  const flame = useRef<Group>(null);
  const group = useRef<Group>(null);
  const at = brazier(view, built, Date.now());
  const topic = view.topic;

  useFrame(() => {
    const fraction = topic ? burnFraction(topic, Date.now()) : 0;
    if (group.current) group.current.userData = { fraction };
    const f = flame.current;
    if (!f) return;
    f.visible = fraction > 0;
    f.scale.set(0.3 + 0.7 * fraction, Math.max(0.01, fraction), 0.3 + 0.7 * fraction);
  });

  if (!at) return null;
  return (
    <group ref={group} name="brazier" position={[at.x, at.y, at.z]}>
      <mesh geometry={BRAZIER} material={toonMaterial('white', { vertexColors: true })} castShadow />
      <group ref={flame} position={[0, BOWL_TOP - 0.05, 0]}>
        <Flame size={1.3} />
      </group>
    </group>
  );
}

/** A cube grows from its foot, and those above it stand on what has grown so far. */
function towerPose(built: readonly Tower[]): PoseOf<CardBlock> {
  const under = new Map(built.flatMap(({ cards }) => cards.map((c, k) => [c.card, cards.slice(0, k)] as const)));
  return ({ card }) => {
    const own = poseOf(motionKey('grow', card));
    const toGrow = under.get(card)!.reduce((sum, below) => sum + 1 - (poseOf(motionKey('grow', below.card))?.tall ?? 1), 0);
    if (toGrow === 0) return own;
    const at = own ?? REST;
    return { ...at, y: at.y - toGrow * BLOCK_STEP, yaw: at.yaw - toGrow * BLOCK_TURN };
  };
}

/**
 * One tower per theme, its pebbles and the current topic's brazier, wherever the phase
 * stands them. An `away` card keeps its slot empty, so nothing above it moves.
 */
export function Towers({ view, ground, away, beats }: { view: PlayerView; ground: Ground; away: ReadonlySet<CardId>; beats: Beats }) {
  const built = useMemo(() => towers(view, ground.heightAt), [view, ground]);
  const cubes = useMemo(() => built.flatMap((t) => t.cards).filter((b) => !away.has(b.card)), [built, away]);
  const pose = useMemo(() => towerPose(built), [built]);
  const stones = useMemo(() => pebbles(view, built), [view, built]);
  const paint = useMemo(() => cubePainter(view), [view]);
  return (
    <>
      <Pads built={built} />
      <CardCubes name="cards-tower" blocks={cubes} format={view.format} paint={paint} pose={pose} />
      <Pebbles list={stones} beats={beats} />
      <Brazier view={view} built={built} />
    </>
  );
}
