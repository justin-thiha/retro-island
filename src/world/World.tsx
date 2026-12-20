import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useThree } from '@react-three/fiber';
import { Color, Matrix4, Quaternion, Vector3, type BufferAttribute, type InstancedMesh, type Mesh, type MeshToonMaterial, type Object3D } from 'three';
import type { Colour, Point } from '../net/protocol';
import type { RoomClient } from '../net/room';
import { seaFor } from '../retro/sea';
import { AimRay } from './AimRay';
import { Beacon } from './Beacon';
import { NotesSheet } from './NotesSheet';
import { CameraRig } from './camera/CameraRig';
import type { Ground } from './ground/ground';
import { islandGround, ISLAND } from './ground/island';
import { Terrain } from './ground/Terrain';
import { InkHull } from './look/InkHull';
import { SkyAndLight } from './look/SkyAndLight';
import { StudyCamera } from './look/StudyCamera';
import { spawnAt } from './player/controller';
import { Player } from './player/Player';
import { FirstPersonArms } from './camera/FirstPersonArms';
import { STILL, type Motion } from './character/locomotion';
import { placeProbes, probeDistances } from './probeFixture';
import { Probes } from './Probes';
import { RemotePlayers } from './RemotePlayers';
import { arrivalAt, ARRIVAL_SPREAD, initialSpawn } from './spawn';
import { STATIONS } from './stations/registry';
import { StationTracker } from './stations/StationTracker';
import { Towers } from './stations/Towers';
import { useCrystalCubes, type CrystalCubes } from './stations/useCrystalCubes';
import { GrabKeys } from './toys/GrabKeys';
import { Holdables, useCarriedCards } from './toys/Holdables';
import { playHorn, playYank, primeAudio, YANK_S } from './teleport';
import { useRetroView } from './useRetroView';
import { WHIRLPOOL } from './whirlpool';
import { WhirlpoolTracker } from './WhirlpoolTracker';
import { WhirlpoolVortex } from './WhirlpoolVortex';

/** One drawn card cube. `body` is the colour it renders, instance or vertex colour times its material's (T49). */
export interface DrawnCube {
  id: string;
  x: number;
  y: number;
  z: number;
  where: 'loose' | 'tower' | 'draft' | 'socket' | 'flying' | 'carried' | 'lying';
  body: string;
}

/** What the world draws right now, read off the scene's meshes, so the harness compares drawn instances with the view. */
export interface WorldDevSnapshot {
  /** Every face-down block, own drafts included. */
  faceDown: number;
  /** The viewer's own drafts, the only face-down blocks that carry an id, with their centres. */
  drafts: DrawnCube[];
  /** Other players' face-down blocks carry no id and share one body colour, read off their material. */
  faceDownBody: string | null;
  looseCards: string[];
  /** Tower cubes grouped by the spot they stand on, read from the instance matrices. */
  towers: { x: number; z: number; cards: string[] }[];
  /** Every revealed cube's centre, loose, stacked and at the crystal. */
  cubes: DrawnCube[];
  /** Cards carried, flying from a throw or lying where they landed (T39). */
  carried: DrawnCube[];
  /** Instanced plate meshes: one per author initials and colour pair drawn. */
  plateMeshes: number;
  /** Meshes that draw card cubes, anywhere in the scene: the latch recolours them in place, so this never grows with it. */
  cardMeshes: number;
  /** Author plates drawn on cubes, one entry per card; empty before the facilitator reveals authors. */
  plates: { card: string; initials: string; colour: string; x: number; y: number; z: number }[];
  towerPads: number;
  pebbles: string[];
  flags: string[];
  /** Every aimable instance of a kind, at a point on its drawn shape: the mesh's `aimAt` local point, else its box centre. A flag's cloth and pole each count. */
  aimables: { kind: string; id: string; x: number; y: number; z: number }[];
  beacon: [number, number] | null;
  brazier: { position: [number, number]; fraction: number } | null;
  /**
   * The summit printout: the notes it prints, the text it draws in reading order, how much of it
   * has fed out, its page count, where its centre is, which way its printed face points
   * (a unit world vector) and the peak it was turned to.
   */
  notes: {
    text: string;
    drawn: string[];
    fed: number;
    pages: number;
    centre: [number, number, number];
    facing: [number, number, number];
    peak: { x: number; y: number; z: number };
  } | null;
  teleports: number;
  horns: number;
  yanks: number;
  /** `flying` names cards whose cube is between the socket and its home right now. */
  crystal: { card: string | null; socket: [number, number, number]; flying: string[] };
  /** Read off the drawn text, not the view. */
  projection: { visible: boolean; text: string; theme: string; centre: [number, number, number] } | null;
}


declare global {
  interface Window {
    __ground?: Ground;
    __world?: () => WorldDevSnapshot;
    /**
     * Dev only: the draw calls the named objects and everything under them make in the next whole frame, scene,
     * shadow and ink passes included. Counted per object, so the rest of the frame moving cannot change it.
     */
    __drawsOf?: (names: string[]) => Promise<number>;
  }
}

function instanceList(scene: Object3D, name: string, key: 'ids' | 'themes'): string[] {
  const mesh = scene.getObjectByName(name) as InstancedMesh | undefined;
  const list = mesh?.userData[key] as string[] | undefined;
  return mesh && list ? list.slice(0, mesh.count) : [];
}

const hex = (c: Color) => `#${c.getHexString().toUpperCase()}`;

function cubes(scene: Object3D, name: string, where: DrawnCube['where']): DrawnCube[] {
  const mesh = scene.getObjectByName(name) as InstancedMesh | undefined;
  const m = new Matrix4();
  const at = new Vector3();
  const c = new Color();
  const tint = (mesh?.material as MeshToonMaterial | undefined)?.color ?? new Color(1, 1, 1);
  return instanceList(scene, name, 'ids').map((id, i) => {
    mesh!.getMatrixAt(i, m);
    at.setFromMatrixPosition(m);
    if (mesh!.instanceColor) mesh!.getColorAt(i, c);
    else c.setRGB(1, 1, 1);
    return { id, x: at.x, y: at.y, z: at.z, where, body: hex(c.multiply(tint)) };
  });
}

function faceDownBody(scene: Object3D): string | null {
  const mesh = scene.getObjectByName('blocks-face-down') as InstancedMesh | undefined;
  return mesh ? hex((mesh.material as MeshToonMaterial).color.clone()) : null;
}

function plateMeshes(scene: Object3D): number {
  let n = 0;
  scene.traverse((o) => {
    if (o.name === 'card-plates' && (o as InstancedMesh).count > 0) n++;
  });
  return n;
}

const CARD_MESHES = new Set(['cards-loose', 'cards-tower', 'cards-carried', 'cards-lying', 'blocks-face-down', 'blocks-drafts', 'crystal-cube', 'crystal-flyer']);

function cardMeshes(scene: Object3D): number {
  let n = 0;
  scene.traverse((o) => {
    if ((o as Mesh).isMesh && CARD_MESHES.has(o.name)) n++;
  });
  return n;
}

function plates(scene: Object3D): WorldDevSnapshot['plates'] {
  const out: WorldDevSnapshot['plates'] = [];
  const m = new Matrix4();
  const at = new Vector3();
  scene.traverse((o) => {
    if (o.name !== 'card-plates') return;
    const mesh = o as InstancedMesh;
    const { cards = [], initials, colour } = mesh.userData as { cards?: string[]; initials: string; colour: string };
    cards.slice(0, mesh.count).forEach((card, i) => {
      mesh.getMatrixAt(i, m);
      at.setFromMatrixPosition(m);
      out.push({ card, initials, colour, x: at.x, y: at.y, z: at.z });
      });
    });
  return out;
}

function aimables(scene: Object3D, kinds: readonly string[]): WorldDevSnapshot['aimables'] {
  const out: WorldDevSnapshot['aimables'] = [];
  const m = new Matrix4();
  const at = new Vector3();
  scene.traverse((o) => {
    const mesh = o as InstancedMesh;
    const { kind, ids, aimAt } = mesh.userData as { kind?: string; ids?: string[]; aimAt?: [number, number, number] };
    if (!mesh.isInstancedMesh || !kind || !kinds.includes(kind) || !ids) return;
    mesh.geometry.computeBoundingBox();
    const centre = aimAt ? new Vector3(...aimAt) : mesh.geometry.boundingBox!.getCenter(new Vector3());
    ids.slice(0, mesh.count).forEach((id, i) => {
      mesh.getMatrixAt(i, m);
      at.copy(centre).applyMatrix4(m).applyMatrix4(mesh.matrixWorld);
      out.push({ kind, id, x: at.x, y: at.y, z: at.z });
    });
  });
  return out;
}

function stacks(scene: Object3D): WorldDevSnapshot['towers'] {
  const groups = new Map<string, WorldDevSnapshot['towers'][number]>();
  for (const { id, x, z } of cubes(scene, 'cards-tower', 'tower')) {
    const key = `${x.toFixed(2)},${z.toFixed(2)}`;
    const group = groups.get(key) ?? { x, z, cards: [] };
    group.cards.push(id);
    groups.set(key, group);
  }
  return [...groups.values()];
}

/** The socket cube and any cube in flight, at their world positions. The body is the first vertex's colour: the body part comes first. */
function crystalCubes(scene: Object3D): DrawnCube[] {
  const out: DrawnCube[] = [];
  const at = new Vector3();
  const c = new Color();
  scene.traverse((o) => {
    const id = o.name === 'crystal-cube' ? o.userData.id : o.name === 'crystal-flyer' ? o.userData.card : undefined;
    if (typeof id !== 'string') return;
    const mesh = o as Mesh;
    o.getWorldPosition(at);
    c.fromBufferAttribute(mesh.geometry.getAttribute('color') as BufferAttribute, 0).multiply((mesh.material as MeshToonMaterial).color);
    out.push({ id, x: at.x, y: at.y, z: at.z, where: o.name === 'crystal-cube' ? 'socket' : 'flying', body: hex(c) });
  });
  return out;
}

function crystalState(scene: Object3D): WorldDevSnapshot['crystal'] {
  const socket = scene.getObjectByName('crystal-socket');
  const at = new Vector3();
  socket?.getWorldPosition(at);
  const cube = scene.getObjectByName('crystal-cube');
  const flying: string[] = [];
  scene.traverse((o) => {
    if (o.name === 'crystal-flyer' && typeof o.userData.card === 'string') flying.push(o.userData.card);
  });
  return { card: typeof cube?.userData.id === 'string' ? cube.userData.id : null, socket: [at.x, at.y, at.z], flying };
}

function projectionState(scene: Object3D): WorldDevSnapshot['projection'] {
  const group = scene.getObjectByName('projection');
  if (!group) return null;
  const text = (name: string) => ((group.getObjectByName(name) as { text?: unknown } | undefined)?.text as string | undefined) ?? '';
  return { visible: group.visible, text: text('projection-text'), theme: text('projection-theme'), centre: group.getWorldPosition(new Vector3()).toArray() };
}

function notesState(sheet: Object3D): NonNullable<WorldDevSnapshot['notes']> {
  const facing = new Vector3(0, 0, 1).applyQuaternion(sheet.getWorldQuaternion(new Quaternion())).normalize();
  return {
    text: String(sheet.userData.text ?? ''),
    drawn: [...((sheet.userData.drawn as string[] | undefined) ?? [])],
    fed: Number(sheet.userData.fed ?? 0),
    pages: Number(sheet.userData.pages ?? 0),
    centre: sheet.getWorldPosition(new Vector3()).toArray(),
    facing: facing.toArray(),
    peak: sheet.userData.peak as { x: number; y: number; z: number },
  };
}

function useWorldDevHook(fx: RefObject<{ teleports: number; horns: number; yanks: number }>) {
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    window.__world = () => {
      const count = (name: string) => (scene.getObjectByName(name) as InstancedMesh | undefined)?.count ?? 0;
      const beam = scene.getObjectByName('beacon');
      const fire = scene.getObjectByName('brazier');
      const sheet = scene.getObjectByName('notes-sheet');
      return {
        faceDown: count('blocks-face-down') + count('blocks-drafts'),
        drafts: cubes(scene, 'blocks-drafts', 'draft'),
        faceDownBody: faceDownBody(scene),
        looseCards: instanceList(scene, 'cards-loose', 'ids'),
        towers: stacks(scene),
        cubes: [...cubes(scene, 'cards-loose', 'loose'), ...cubes(scene, 'cards-tower', 'tower'), ...crystalCubes(scene)],
        carried: [...cubes(scene, 'cards-carried', 'carried'), ...cubes(scene, 'cards-lying', 'lying')],
        plates: plates(scene),
        plateMeshes: plateMeshes(scene),
        cardMeshes: cardMeshes(scene),
        towerPads: count('tower-pads'),
        pebbles: instanceList(scene, 'pebbles', 'themes'),
        flags: instanceList(scene, 'flags', 'ids'),
        aimables: aimables(scene, ['flag', 'signpost']),
        beacon: beam ? [beam.position.x, beam.position.z] : null,
        brazier: fire ? { position: [fire.position.x, fire.position.z], fraction: (fire.userData.fraction as number | undefined) ?? 1 } : null,
        notes: sheet ? notesState(sheet) : null,
        ...fx.current,
        crystal: crystalState(scene),
        projection: projectionState(scene),
      };
    };
    window.__drawsOf = (names) =>
      new Promise((done) => {
        const meshes: Mesh[] = [];
        scene.traverse((o) => {
          if (names.includes(o.name)) o.traverse((m) => void ((m as Mesh).isMesh && meshes.push(m as Mesh)));
        });
        const own = meshes.map((m) => ({ m, render: m.onBeforeRender, shadow: m.onBeforeShadow }));
        let draws = 0;
        for (const { m, render, shadow } of own) {
          m.onBeforeRender = (...args) => (draws++, render.apply(m, args));
          m.onBeforeShadow = (...args) => (draws++, shadow.apply(m, args));
        }
        // From one rAF callback to the next, the canvas renders exactly one frame.
        requestAnimationFrame(() => {
          draws = 0;
          requestAnimationFrame(() => {
            for (const { m, render, shadow } of own) Object.assign(m, { onBeforeRender: render, onBeforeShadow: shadow });
            done(draws);
          });
        });
      });
    return () => {
      delete window.__world;
      delete window.__drawsOf;
    };
  }, [scene, fx]);
}

interface WorldProps {
  fade: RefObject<HTMLDivElement | null>;
  room: RoomClient;
  colour: Colour;
  name: string;
  /** The current stop from the latest welcome; a new object after every reconnect. */
  spawn: Point;
  /** The player swam into the whirlpool: their session ends. */
  onDive: () => void;
}

export function World({ fade, room, colour, name, spawn: stop, onDive }: WorldProps) {
  const ground = islandGround;
  const spawn = useRef(initialSpawn(window.location.search, stop)).current;
  const firstStop = useRef(stop).current;
  const player = useRef(spawnAt(ground, spawn.x, spawn.z));
  const yaw = useRef(spawn.yaw);
  const teleportedAt = useRef<number | null>(null);
  const motion = useRef<Motion>(STILL);
  const fx = useRef({ teleports: 0, horns: 0, yanks: 0 });
  const probes = useRef(placeProbes(spawn, ground, probeDistances(window.location.search, import.meta.env.DEV))).current;
  const view = useRetroView(room);
  const flights = useCrystalCubes(view, ground.heightAt);
  const carried = useCarriedCards(room.getView().retro?.toys ?? null);
  const crystal = useMemo<CrystalCubes>(
    () => (carried.size ? { ...flights, away: new Set([...flights.away, ...carried]) } : flights),
    [flights, carried],
  );
  useWorldDevHook(fx);

  useEffect(() => {
    window.addEventListener('pointerdown', primeAudio);
    window.addEventListener('keydown', primeAudio);
    return () => {
      window.removeEventListener('pointerdown', primeAudio);
      window.removeEventListener('keydown', primeAudio);
    };
  }, []);

  // A reconnect is a new welcome: the body moves to the current stop, as a refresh would.
  useEffect(() => {
    if (stop === firstStop) return;
    const at = arrivalAt(stop);
    player.current = spawnAt(ground, at.x, at.z);
  }, [stop, firstStop, ground]);

  useEffect(
    () =>
      room.onTeleport((x, z) => {
        const r = ARRIVAL_SPREAD * Math.sqrt(Math.random());
        const a = Math.random() * Math.PI * 2;
        player.current = spawnAt(ground, x + r * Math.cos(a), z + r * Math.sin(a));
        teleportedAt.current = performance.now();
        fx.current.teleports += 1;
        if (playYank()) fx.current.yanks += 1;
        if (playHorn(YANK_S)) fx.current.horns += 1;
      }),
    [room, ground],
  );

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    window.__ground = ground;
    return () => {
      delete window.__ground;
    };
  }, [ground]);

  return (
    <>
      <SkyAndLight startedAt={view?.startedAt ?? null} />
      <Terrain ground={ground} island={ISLAND} />
      {view && (
        <>
          {STATIONS.map(({ id, Render }) => (
            <Render key={id} view={view} ground={ground} crystal={crystal} />
          ))}
          <Towers view={view} ground={ground} away={crystal.away} />
          <Beacon view={view} ground={ground} />
          <NotesSheet view={view} ground={ground} />
        </>
      )}
      <Player
        ground={ground}
        state={player}
        yaw={yaw}
        fade={fade}
        teleportedAt={teleportedAt}
        room={room}
        colour={colour}
        name={name}
        sea={view ? seaFor(view.phase) : 'closed'}
        whirlpool={WHIRLPOOL}
        onDive={onDive}
        motionOut={motion}
      />
      <WhirlpoolVortex />
      <WhirlpoolTracker player={player} />
      <RemotePlayers room={room} ground={ground} />
      <CameraRig ground={ground} player={player} yaw={yaw} />
      <FirstPersonArms room={room} colour={colour} motion={motion} />
      {view && <Holdables room={room} view={view} />}
      <StationTracker player={player} />
      <AimRay player={player} />
      <GrabKeys room={room} />
      <Probes probes={probes} />
      {import.meta.env.DEV && <StudyCamera ground={ground} />}
      <InkHull />
    </>
  );
}
