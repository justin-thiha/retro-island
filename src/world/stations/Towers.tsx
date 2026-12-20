import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CylinderGeometry, Euler, Matrix4, Quaternion, Vector3, type BufferGeometry, type Group, type InstancedMesh } from 'three';
import type { PlayerView } from '../../retro/project';
import type { CardId } from '../../retro/types';
import type { Ground } from '../ground/ground';
import { markInteractableInstances } from '../aim';
import { Flame } from '../look/Flame';
import type { PaletteRole } from '../look/palette';
import { paintedParts } from '../look/shapes';
import { toonMaterial } from '../look/toon';
import { CardCubes } from './CardBlocks';
import { cubePainter } from './cubeColour';
import { capacityFor, useInstances } from './instances';
import { brazier, burnFraction, PAD_RADIUS, pebbles, towers, type Pebble, type Tower } from './layout';

const DROP_HEIGHT = 6;
const DROP_SECONDS = 0.7;

function Pads({ built }: { built: readonly Tower[] }) {
  const mesh = useRef<InstancedMesh>(null);
  const bases = useMemo(() => built.map((t) => t.base), [built]);
  useInstances(mesh, bases, { lift: 0.1, tag: (m) => markInteractableInstances(m, 'tower', built.map((t) => t.theme)) });
  const capacity = capacityFor(built.length);
  return (
    <instancedMesh key={capacity} ref={mesh} name="tower-pads" args={[undefined, toonMaterial('path'), capacity]} count={0} receiveShadow>
      <cylinderGeometry args={[PAD_RADIUS - 0.1, PAD_RADIUS, 0.2, 10]} />
    </instancedMesh>
  );
}

/**
 * All pebbles are one mesh, so the stacks shown at close start their drop in the same
 * frame: the whole mesh is lifted at the switch and falls back together.
 */
function Pebbles({ kind, list }: { kind: 'open' | 'closed'; list: readonly Pebble[] }) {
  const mesh = useRef<InstancedMesh>(null);
  const group = useRef<Group>(null);
  const was = useRef(kind);
  const droppedAt = useRef<number | null>(null);
  useInstances(mesh, list, { tag: (m) => (m.userData = { ...m.userData, themes: list.map((p) => p.theme) }) });

  useLayoutEffect(() => {
    if (was.current === 'open' && kind === 'closed') {
      droppedAt.current = performance.now();
      if (group.current) group.current.position.y = DROP_HEIGHT;
    }
    was.current = kind;
  }, [kind]);

  useFrame(() => {
    const g = group.current;
    if (!g || droppedAt.current === null) return;
    const t = Math.min(1, (performance.now() - droppedAt.current) / 1000 / DROP_SECONDS);
    g.position.y = DROP_HEIGHT * (1 - t * t);
    if (t >= 1) droppedAt.current = null;
  });

  const capacity = capacityFor(list.length);
  return (
    <group ref={group}>
      <instancedMesh key={capacity} ref={mesh} name="pebbles" args={[undefined, toonMaterial('card'), capacity]} count={0} castShadow>
        <icosahedronGeometry args={[0.3, 0]} />
      </instancedMesh>
    </group>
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

/**
 * One tower per theme, its pebbles and the current topic's brazier, wherever the phase
 * stands them. An `away` card keeps its slot empty, so nothing above it moves.
 */
export function Towers({ view, ground, away }: { view: PlayerView; ground: Ground; away: ReadonlySet<CardId> }) {
  const built = useMemo(() => towers(view, ground.heightAt), [view, ground]);
  const cubes = useMemo(() => built.flatMap((t) => t.cards).filter((b) => !away.has(b.card)), [built, away]);
  const stones = useMemo(() => pebbles(view, built), [view, built]);
  const paint = useMemo(() => cubePainter(view), [view]);
  return (
    <>
      <Pads built={built} />
      <CardCubes name="cards-tower" blocks={cubes} paint={paint} />
      <Pebbles kind={stones.kind} list={stones.list} />
      <Brazier view={view} built={built} />
    </>
  );
}
