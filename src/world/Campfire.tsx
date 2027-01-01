import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { DodecahedronGeometry, type Group, type InstancedMesh } from 'three';
import look from '../../art/island/look.json';
import { MAX_LOGS } from '../board/campfire';
import { MOOD_INFO } from '../board/moods';
import { Flame } from './look/Flame';
import { place } from './look/KitInstances';
import { DEPTH } from './look/meshKind';
import { PALETTE, type PaletteRole } from './look/palette';
import type { Prop } from './look/scenery';
import { toonMaterial } from './look/toon';
import type { HealthView, MoodView } from '../retro/project';
import { MOODS, type Mood } from '../retro/types';
import { sincePlayed, type Beats } from './fx/useBeats';
import type { Ground } from './ground/ground';
import { STOPS } from './ground/stops';
import { motionKey } from './motion/diff';
import { anyPlaying, poseOf } from './motion/playing';
import { useInstances } from './stations/instances';
import type { StationProps } from './stations/registry';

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

const ANSWER = look.stations.fire.answerStones;
const [ALONG, UP, ACROSS] = ANSWER.size as [number, number, number];
const ANSWER_STONE = new DodecahedronGeometry(1, 0).scale(ALONG, UP, ACROSS);

/**
 * One plain stone per person who has answered the health check (T83), the ring always filling from the same
 * end. A close stops sending the count, so the stones stay as they were.
 */
function AnswerStones({ health, ground }: { health: HealthView; ground: Ground }) {
  const mesh = useRef<InstancedMesh>(null);
  const last = useRef(0);
  const answered = (last.current = health.kind === 'open' ? health.answered : health.kind === 'off' ? 0 : last.current);
  const stones = useMemo(
    () =>
      Array.from({ length: Math.min(answered, ANSWER.most) }, (_, i) => {
        const a = ((ANSWER.start + i * ANSWER.step) * Math.PI) / 180;
        const x = STOPS.fire.x + Math.cos(a) * ANSWER.r;
        const z = STOPS.fire.z + Math.sin(a) * ANSWER.r;
        return { x, y: ground.heightAt(x, z) + UP * 0.6, z, yaw: Math.PI / 2 - a };
      }),
    [answered, ground],
  );
  useInstances(mesh, stones);
  return <instancedMesh ref={mesh} name="answer-stones" args={[ANSWER_STONE, toonMaterial(ANSWER.role as PaletteRole, { kind: 'instanced' }), ANSWER.most]} count={0} customDepthMaterial={DEPTH.instanced} castShadow receiveShadow />;
}

/** The fire's stone ring, its kindling and the log benches round it. */
export function fireProps(ground: Ground): Prop[] {
  const { x, z } = STOPS.fire;
  const y = ground.heightAt(x, z);
  const benches = Array.from({ length: 4 }, (_, i) => {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const bx = x + Math.cos(a) * BENCH_RADIUS;
    const bz = z + Math.sin(a) * BENCH_RADIUS;
    return place(bx, ground.heightAt(bx, bz) - 0.05, bz, Math.PI / 2 - a, [2.4 / 3.2, 1.4 / 1.6, 1.2 / 1.6]);
  });
  return [
    { shape: 'fireStones', at: [place(x, y - 0.05, z)] },
    { shape: 'fireLogs', at: [place(x, y + 0.02, z, 0.6)] },
    { shape: 'log', at: benches },
  ];
}

const catching = (_: unknown, k: number) => poseOf(motionKey('catch', k));

// fx.json's campfireSparks: "The flame swells by a third and settles over the first 710 ms." The shape is the lab's.
const SWELL = 0.34;
const SWELL_MS = 710;

/** The fire's answer to a log catching, by `flare`, and to the mood check closing. */
function SwellingFlame({ size, beats, flare }: { size: number; beats: Beats; flare: () => number }) {
  const group = useRef<Group>(null);
  useFrame(() => {
    const played = beats.current.moods;
    const ms = played?.show ? sincePlayed(played)! : SWELL_MS;
    const swell = SWELL * Math.sin(Math.min(1, ms / SWELL_MS) * Math.PI);
    group.current?.scale.set(1 + swell / 2, 1 + swell, 1 + swell / 2).multiplyScalar(1 + flare());
  });
  return (
    <group ref={group} position={[0, 0.2, 0]}>
      <Flame size={size} />
    </group>
  );
}

/** What changes at the campfire: one log per logged mood, a flame that grows with them, and the health check's answer stones. */
export function Campfire({ view, ground, beats }: StationProps) {
  const mood = view.mood;
  const logs = useRef<InstancedMesh>(null);
  const { x, z } = STOPS.fire;
  const y = ground.heightAt(x, z);
  const last = useRef<string[]>([]);
  const colours = useMemo(() => (last.current = logColours(mood) ?? last.current), [mood]);

  const pile = useMemo(
    () =>
      colours.map((colour, i) => {
        const a = i * 1.1;
        return { colour, x: Math.cos(a) * 0.55, y: 0.25 + Math.floor(i / LOGS_PER_LAYER) * 0.3, z: Math.sin(a) * 0.55, yaw: Math.PI / 2 - a, lean: Math.PI / 2 };
      }),
    [colours],
  );
  useInstances(logs, pile, { colour: (log) => log.colour, pose: catching });

  const flare = () => Math.max(0, ...(anyPlaying() ? pile.map((log, k) => catching(log, k)?.flare ?? 0) : []));

  const flame = 0.6 + colours.length * 0.08;
  return (
    <>
      <AnswerStones health={view.health} ground={ground} />
      <group position={[x, y, z]}>
        <instancedMesh ref={logs} args={[undefined, toonMaterial('white', { kind: 'tinted' }), MAX_LOGS]} count={0} customDepthMaterial={DEPTH.tinted} castShadow>
          <cylinderGeometry args={[0.18, 0.18, 1.4, 8]} />
        </instancedMesh>
        {colours.length > 0 && <SwellingFlame size={flame} beats={beats} flare={flare} />}
      </group>
    </>
  );
}
