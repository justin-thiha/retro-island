import { Suspense, useLayoutEffect, useMemo, useRef } from 'react';
import { Color, Object3D, type InstancedMesh } from 'three';
import { MOOD_INFO } from '../board/moods';
import { Flame } from './look/Flame';
import { KitInstances, place } from './look/KitInstances';
import { PALETTE } from './look/palette';
import { toonMaterial } from './look/toon';
import type { MoodView } from '../retro/project';
import { MOODS, type Mood } from '../retro/types';
import { STOPS } from './ground/stops';
import type { StationProps } from './stations/registry';

const MAX_LOGS = 24;
const LOGS_PER_LAYER = 6;
const WOOD = PALETTE.wood;
const BENCH_RADIUS = 4;

/**
 * One colour per drawn log. Neutral wood while open, so the fire shows only the count.
 * After close, a histogram's moods spread over the drawn logs in proportion. Null
 * for a check closed without one: the count is no longer sent, so the fire keeps what it showed.
 */
function logColours(mood: MoodView): string[] | null {
  if (mood.kind === 'open') return Array<string>(Math.min(mood.logged, MAX_LOGS)).fill(WOOD);
  const histogram = mood.histogram;
  if (!histogram) return null;
  const each: Mood[] = MOODS.flatMap((m) => Array<Mood>(histogram[m]).fill(m));
  const drawn = Math.min(each.length, MAX_LOGS);
  return Array.from({ length: drawn }, (_, i) => MOOD_INFO[each[Math.floor((i * each.length) / drawn)]!].colour);
}

/** The campfire: a stone ring, log benches round it, one log per logged mood, and a flame that grows with them. */
export function Campfire({ view, ground }: StationProps) {
  const mood = view.mood;
  const logs = useRef<InstancedMesh>(null);
  const { x, z } = STOPS.fire;
  const y = ground.heightAt(x, z);
  const last = useRef<string[]>([]);
  const colours = useMemo(() => (last.current = logColours(mood) ?? last.current), [mood]);

  useLayoutEffect(() => {
    const mesh = logs.current;
    if (!mesh) return;
    const o = new Object3D();
    const c = new Color();
    colours.forEach((colour, i) => {
      const a = i * 1.1;
      const layer = Math.floor(i / LOGS_PER_LAYER);
      o.position.set(Math.cos(a) * 0.55, 0.25 + layer * 0.3, Math.sin(a) * 0.55);
      o.rotation.set(0, -a, Math.PI / 2);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, c.set(colour));
    });
    mesh.count = colours.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [colours]);

  const flame = 0.6 + colours.length * 0.08;
  const kit = useMemo(
    () => ({
      ring: [place(x, y - 0.05, z)],
      kindling: [place(x, y + 0.02, z, 0.6)],
      benches: Array.from({ length: 4 }, (_, i) => {
        const a = (i / 4) * Math.PI * 2 + 0.4;
        const bx = x + Math.cos(a) * BENCH_RADIUS;
        const bz = z + Math.sin(a) * BENCH_RADIUS;
        return place(bx, ground.heightAt(bx, bz) - 0.05, bz, Math.PI / 2 - a, [2.4 / 3.2, 1.4 / 1.6, 1.2 / 1.6]);
      }),
    }),
    [x, y, z, ground],
  );
  return (
    <>
      <Suspense fallback={null}>
        <KitInstances piece="fireStones" at={kit.ring} />
        <KitInstances piece="fireLogs" at={kit.kindling} />
        <KitInstances piece="log" at={kit.benches} />
      </Suspense>
      <group position={[x, y, z]}>
        <instancedMesh ref={logs} args={[undefined, toonMaterial('white'), MAX_LOGS]} count={0} castShadow>
          <cylinderGeometry args={[0.18, 0.18, 1.4, 8]} />
        </instancedMesh>
        {colours.length > 0 && <Flame size={flame} position={[0, 0.2, 0]} />}
      </group>
    </>
  );
}
