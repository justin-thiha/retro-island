import { Suspense, useEffect, useMemo, useRef, type RefObject } from 'react';
import { useThree } from '@react-three/fiber';
import { Color, Matrix4, Quaternion, Vector3, type BufferAttribute, type BufferGeometry, type InstancedMesh, type Mesh, type MeshToonMaterial, type Object3D } from 'three';
import { play } from '../app/sound';
import type { Colour, Point } from '../net/protocol';
import type { Recipe } from '../app/quality';
import type { RoomClient } from '../net/room';
import { seaFor } from '../retro/sea';
import { AimRay } from './AimRay';
import { Beacon } from './Beacon';
import { useCovers } from './cover/useCovers';
import { Motions } from './motion/Motions';
import { NotesSheet } from './NotesSheet';
import { logDraws, type FrameDraws } from './drawLog';
import { CameraRig } from './camera/CameraRig';
import { Particles } from './fx/Particles';
import { useBeats } from './fx/useBeats';
import type { Ground } from './ground/ground';
import { islandGround, ISLAND } from './ground/island';
import { Terrain } from './ground/Terrain';
import { InkHull } from './look/InkHull';
import { Scenery } from './Scenery';
import { SkyAndLight } from './look/SkyAndLight';
import { StudyCamera } from './look/StudyCamera';
import { spawnAt } from './player/controller';
import { Player } from './player/Player';
import { FirstPersonArms } from './camera/FirstPersonArms';
import { STILL, type Motion } from './character/locomotion';
import { PoseNameTags } from './character/NameTags';
import { Smoke } from './character/Smoke';
import { placeProbes, probeDistances } from './probeFixture';
import { Probes } from './Probes';
import { RemotePlayers } from './RemotePlayers';
import { arrivalAt, gatherSpot, initialSpawn } from './spawn';
import { STATIONS } from './stations/registry';
import type { PlateGroup } from './stations/layout';
import { StationTracker } from './stations/StationTracker';
import { TallyCover } from './stations/TallyCover';
import { Towers } from './stations/Towers';
import { SummitReads } from './stations/SummitReads';
import { useCrystalCubes, type CrystalCubes } from './stations/useCrystalCubes';
import { GrabKeys } from './toys/GrabKeys';
import { Holdables, useCarriedCards } from './toys/Holdables';
import { Throwables } from './toys/Throwables';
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
  /** The centre of each of the other players' face-down blocks as drawn this frame, its landing included. They carry no id (D5). */
  faceDownAt: { x: number; y: number; z: number }[];
  /** The viewer's own drafts, the only face-down blocks that carry an id, with their centres. */
  drafts: DrawnCube[];
  /** Other players' face-down blocks carry no id and share one body colour, read off their material. */
  faceDownBody: string | null;
  looseCards: string[];
  /** The meadow's stones and the column names on their plaques, in the format's order. */
  monoliths: { stones: number; labels: string[] };
  /** Tower cubes grouped by the spot they stand on, read from the instance matrices. */
  towers: { x: number; z: number; cards: string[] }[];
  /** Every revealed cube's centre, loose, stacked and at the crystal. */
  cubes: DrawnCube[];
  /** Cards carried, flying from a throw or lying where they landed (T39). */
  carried: DrawnCube[];
  /** Meshes that draw author plates: one for the loose cubes and one for the towers, however many authors. */
  plateMeshes: number;
  /** Meshes that draw card cubes, anywhere in the scene: the latch recolours them in place, so this never grows with it. */
  cardMeshes: number;
  /** Author plates drawn on cubes, one entry per card; empty before the facilitator reveals authors. */
  plates: { card: string; initials: string; colour: string; x: number; y: number; z: number }[];
  towerPads: number;
  pebbles: string[];
  /** Each pebble's height, in the order of `pebbles`, or null while it waits to fall. */
  pebbleHeights: (number | null)[];
  /** The tally cover: standing, in pieces, or gone. */
  cover: 'whole' | 'broken' | null;
  flags: string[];
  /** How far each flag's cloth reaches from its pole, as drawn this frame: 1 open, under that while it is a draft or unfurling. */
  clothReach: Record<string, number>;
  /** The flags wearing the action's cloth. */
  actionCloths: string[];
  /** The flags wearing the experiment's cloth. */
  experimentCloths: string[];
  /** Every lit lantern and where it stands. */
  lanterns: { id: string; x: number; z: number }[];
  /** Every aimable instance of a kind, at a point on its drawn shape: the mesh's `aimAt` local point, else its box centre. A flag's cloth and pole each count. */
  aimables: { kind: string; id: string; x: number; y: number; z: number }[];
  beacon: [number, number] | null;
  /** How many times its own width the beam is drawn, past 1 while it swells. */
  beaconSwell: number;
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
  /** The ridge sign: the lines it draws in reading order (none while blank), its centre and the way it faces. */
  sign: { drawn: string[]; centre: [number, number, number]; facing: [number, number, number] } | null;
  /** The rating stones as this page numbers them, `chosen` the one it draws as the player's answer. None while the rating is closed. */
  stones: { score: number; x: number; z: number; chosen: boolean }[];
  /** Where the campfire's answer stones are drawn, in the order they fill. */
  answerStones: [number, number][];
  /** Who else is drawn holding a flag (always blank) and the player's own, with its number (null while blank) and how squarely a face of its cloth meets the camera, 0 edge on to 1. */
  heldFlags: { others: ({ id: string } & HeldFlagDraw)[]; own: ({ score: number | null; facesCamera: number } & HeldFlagDraw) | null };
  teleports: number;
  horns: number;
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
    /** Dev only: every draw call of the next whole frame, by pass and object. */
    __draws?: () => Promise<FrameDraws>;
  }
}

function instanceList(scene: Object3D, name: string, key: 'ids' | 'themes'): string[] {
  const mesh = scene.getObjectByName(name) as InstancedMesh | undefined;
  const list = mesh?.userData[key] as string[] | undefined;
  return mesh && list ? list.slice(0, mesh.count) : [];
}

/** Where an instance stands on the ground. */
function spotOf(scene: Object3D, name: string, i: number): { x: number; z: number } {
  const at = new Matrix4();
  (scene.getObjectByName(name) as InstancedMesh).getMatrixAt(i, at);
  return { x: at.elements[12]!, z: at.elements[14]! };
}

function centres(scene: Object3D, name: string): WorldDevSnapshot['faceDownAt'] {
  const mesh = scene.getObjectByName(name) as InstancedMesh | undefined;
  const m = new Matrix4();
  return Array.from({ length: mesh?.count ?? 0 }, (_, i) => {
    mesh!.getMatrixAt(i, m);
    const [x, y, z] = new Vector3().setFromMatrixPosition(m).toArray();
    return { x, y, z };
  });
}

function pebbleHeights(scene: Object3D): (number | null)[] {
  const at = new Matrix4();
  return instanceList(scene, 'pebbles', 'themes').map((_, i) => {
    (scene.getObjectByName('pebbles') as InstancedMesh).getMatrixAt(i, at);
    return at.elements[0] === 0 ? null : at.elements[13]!;
  });
}

function clothReach(scene: Object3D, name: string): Record<string, number> {
  const at = new Matrix4();
  const scale = new Vector3();
  return Object.fromEntries(
    instanceList(scene, name, 'ids').map((id, i) => {
      (scene.getObjectByName(name) as InstancedMesh).getMatrixAt(i, at);
      return [id, Math.round(scale.setFromMatrixScale(at).x * 1000) / 1000];
    }),
  );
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
    if (o.name === 'card-plates') n++;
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

/** Each plate's middle, read from the four corners it is drawn with. */
function plates(scene: Object3D): WorldDevSnapshot['plates'] {
  const out: WorldDevSnapshot['plates'] = [];
  const corner = new Vector3();
  scene.traverse((o) => {
    if (o.name !== 'card-plates') return;
    const { geometry, userData } = o as Mesh;
    const drawn = (userData.groups as readonly PlateGroup[]).flatMap((g) => g.plates.map((p) => ({ card: p.card, ...g.author })));
    drawn.forEach(({ card, initials, colour }, i) => {
      const at = new Vector3();
      for (let k = 0; k < 4; k++) at.addScaledVector(corner.fromBufferAttribute(geometry.getAttribute('position'), i * 4 + k), 1 / 4);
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

const facingOf = (o: Object3D) => new Vector3(0, 0, 1).applyQuaternion(o.getWorldQuaternion(new Quaternion())).normalize().toArray();

function signState(face: Object3D): NonNullable<WorldDevSnapshot['sign']> {
  return { drawn: face.visible ? [...((face.userData.drawn as string[] | undefined) ?? [])] : [], centre: face.getWorldPosition(new Vector3()).toArray(), facing: facingOf(face) };
}

function notesState(sheet: Object3D): NonNullable<WorldDevSnapshot['notes']> {
  return {
    text: String(sheet.userData.text ?? ''),
    drawn: [...((sheet.userData.drawn as string[] | undefined) ?? [])],
    fed: Number(sheet.userData.fed ?? 0),
    pages: Number(sheet.userData.pages ?? 0),
    centre: sheet.getWorldPosition(new Vector3()).toArray(),
    facing: facingOf(sheet),
    peak: sheet.userData.peak as { x: number; y: number; z: number },
  };
}

function answerStones(scene: Object3D): WorldDevSnapshot['answerStones'] {
  const mesh = scene.getObjectByName('answer-stones') as InstancedMesh | undefined;
  if (!mesh) return [];
  const at = new Matrix4();
  return Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, at);
    return [at.elements[12]!, at.elements[14]!];
  });
}

type HeldFlagDraw = Record<'grip' | 'cloth', [number, number, number]>;

function heldFlags(scene: Object3D, camera: Object3D): WorldDevSnapshot['heldFlags'] {
  const own = scene.getObjectByName('own-flag');
  const mesh = scene.getObjectByName('held-flags') as InstancedMesh | undefined;
  const at = new Matrix4();
  /** The middle of the cloth, read from the geometry: its far edge in x and its pole's top. */
  const draw = (geometry: BufferGeometry, m: Matrix4): HeldFlagDraw => {
    geometry.computeBoundingBox();
    const { max } = geometry.boundingBox!;
    return { grip: new Vector3().setFromMatrixPosition(m).toArray(), cloth: new Vector3(max.x / 2, max.y, 0).applyMatrix4(m).toArray() };
  };
  const other = (i: number) => {
    mesh!.getMatrixAt(i, at);
    return draw(mesh!.geometry, at);
  };
  const ownDraw = () => {
    own!.updateWorldMatrix(true, false);
    const drawn = draw((own!.children[0] as Mesh).geometry, own!.matrixWorld);
    const face = new Vector3().setFromMatrixColumn(own!.matrixWorld, 2).normalize();
    return { ...drawn, facesCamera: Math.abs(face.dot(camera.position.clone().sub(new Vector3(...drawn.cloth)).normalize())) };
  };
  return {
    others: ((mesh?.userData.holders as string[] | undefined) ?? []).map((id, i) => ({ id, ...other(i) })),
    own: own?.visible ? { score: (own.userData.score as number | null | undefined) ?? null, ...ownDraw() } : null,
  };
}

function useWorldDevHook(fx: RefObject<{ teleports: number; horns: number }>) {
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    window.__world = () => {
      const count = (name: string) => (scene.getObjectByName(name) as InstancedMesh | undefined)?.count ?? 0;
      const beam = scene.getObjectByName('beacon');
      const fire = scene.getObjectByName('brazier');
      const sheet = scene.getObjectByName('notes-sheet');
      const sign = scene.getObjectByName('topic-sign-text');
      return {
        faceDown: count('blocks-face-down') + count('blocks-drafts'),
        faceDownAt: centres(scene, 'blocks-face-down'),
        drafts: cubes(scene, 'blocks-drafts', 'draft'),
        faceDownBody: faceDownBody(scene),
        looseCards: instanceList(scene, 'cards-loose', 'ids'),
        monoliths: { stones: (scene.getObjectByName('scenery')?.userData.monoliths as number | undefined) ?? 0, labels: (scene.getObjectByName('monolith-plaques')?.userData.drawn as string[] | undefined) ?? [] },
        towers: stacks(scene),
        cubes: [...cubes(scene, 'cards-loose', 'loose'), ...cubes(scene, 'cards-tower', 'tower'), ...crystalCubes(scene)],
        carried: [...cubes(scene, 'cards-carried', 'carried'), ...cubes(scene, 'cards-lying', 'lying')],
        plates: plates(scene),
        plateMeshes: plateMeshes(scene),
        cardMeshes: cardMeshes(scene),
        towerPads: count('tower-pads'),
        pebbles: instanceList(scene, 'pebbles', 'themes'),
        pebbleHeights: pebbleHeights(scene),
        cover: (scene.getObjectByName('tally-cover')?.userData.state as WorldDevSnapshot['cover'] | undefined) ?? null,
        flags: instanceList(scene, 'flags', 'ids'),
        clothReach: { ...clothReach(scene, 'action-cloths'), ...clothReach(scene, 'experiment-cloths') },
        actionCloths: instanceList(scene, 'action-cloths', 'ids'),
        experimentCloths: instanceList(scene, 'experiment-cloths', 'ids'),
        lanterns: instanceList(scene, 'lanterns', 'ids').map((id, i) => ({ id, ...spotOf(scene, 'lanterns', i) })),
        aimables: aimables(scene, ['flag', 'signpost']),
        beacon: beam ? [beam.position.x, beam.position.z] : null,
        beaconSwell: beam?.scale.x ?? 1,
        brazier: fire ? { position: [fire.position.x, fire.position.z], fraction: (fire.userData.fraction as number | undefined) ?? 1 } : null,
        notes: sheet ? notesState(sheet) : null,
        sign: sign ? signState(sign) : null,
        stones: (scene.getObjectByName('rating-stones')?.userData.stones as WorldDevSnapshot['stones'] | undefined) ?? [],
        answerStones: answerStones(scene),
        heldFlags: heldFlags(scene, camera),
        ...fx.current,
        crystal: crystalState(scene),
        projection: projectionState(scene),
      };
    };
    window.__draws = () => logDraws(gl, scene);
    window.__drawsOf = async (names) => {
      const { draws } = await logDraws(gl, scene);
      return draws.filter((d) => d.names.some((n) => names.includes(n))).reduce((n, d) => n + d.calls, 0);
    };
    return () => {
      delete window.__world;
      delete window.__drawsOf;
      delete window.__draws;
    };
  }, [gl, scene, camera, fx]);
}

interface WorldProps {
  fade: RefObject<HTMLDivElement | null>;
  room: RoomClient;
  recipe: Recipe;
  colour: Colour;
  name: string;
  /** The current stop from the latest welcome; a new object after every reconnect. */
  spawn: Point;
  /** The player swam into the whirlpool: their session ends. */
  onDive: () => void;
}

export function World({ fade, room, recipe, colour, name, spawn: stop, onDive }: WorldProps) {
  const ground = islandGround;
  const spawn = useRef(initialSpawn(window.location.search, stop, room.localPose())).current;
  const firstStop = useRef(stop).current;
  const player = useRef(spawnAt(ground, spawn.x, spawn.z));
  const yaw = useRef(spawn.yaw);
  const motion = useRef<Motion>(STILL);
  const fx = useRef({ teleports: 0, horns: 0 });
  const jumps = useRef(0);
  const probes = useRef(placeProbes(spawn, ground, probeDistances(window.location.search, import.meta.env.DEV))).current;
  const view = useRetroView(room);
  const flights = useCrystalCubes(view, ground.heightAt);
  const carried = useCarriedCards(room.getView().retro?.toys ?? null);
  const crystal = useMemo<CrystalCubes>(
    () => (carried.size ? { ...flights, away: new Set([...flights.away, ...carried]) } : flights),
    [flights, carried],
  );
  const beats = useBeats(room, ground);
  const covers = useCovers({ player, stop });
  const { gather } = covers;
  // What stands for the phase itself changes while a cover hides it.
  const phaseView = covers.before ?? view;
  useWorldDevHook(fx);

  // A reconnect is a new welcome: the body moves to the current stop, as a refresh would.
  useEffect(() => {
    if (stop === firstStop) return;
    const at = arrivalAt(stop);
    player.current = spawnAt(ground, at.x, at.z);
  }, [stop, firstStop, ground]);

  useEffect(
    () =>
      room.onTeleport((x, z) => {
        const at = gatherSpot({ x, z });
        gather(() => {
          player.current = spawnAt(ground, at.x, at.z);
          jumps.current += 1;
          fx.current.teleports += 1;
        });
        if (play('horn')) fx.current.horns += 1;
      }),
    [room, ground, gather],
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
      <SkyAndLight startedAt={view?.startedAt ?? null} shadows={recipe.shadows} />
      <Terrain ground={ground} island={ISLAND} />
      <Suspense fallback={null}>
        <Scenery ground={ground} island={ISLAND} format={view?.format ?? null} />
      </Suspense>
      {view && (
        <>
          {STATIONS.map(({ id, Render }) => (
            <Render key={id} view={id === 'ridge' ? (phaseView ?? view) : view} ground={ground} crystal={crystal} beats={beats} />
          ))}
          {phaseView && <Towers view={phaseView} ground={ground} away={crystal.away} beats={beats} />}
          {phaseView && <Beacon view={phaseView} ground={ground} />}
          {phaseView && <NotesSheet view={phaseView} ground={ground} />}
        </>
      )}
      <TallyCover standing={phaseView?.phase === 'vote' && phaseView.votes.kind === 'open'} beats={beats} ground={ground} />
      <Player
        ground={ground}
        state={player}
        yaw={yaw}
        fade={fade}
        room={room}
        colour={colour}
        name={name}
        oneTagOverlay={recipe.oneTagOverlay}
        sea={phaseView ? seaFor(phaseView.phase) : 'closed'}
        whirlpool={WHIRLPOOL}
        onDive={onDive}
        motionOut={motion}
      />
      <WhirlpoolVortex />
      <WhirlpoolTracker player={player} />
      <RemotePlayers room={room} ground={ground} oneTagOverlay={recipe.oneTagOverlay} />
      <CameraRig ground={ground} player={player} yaw={yaw} room={room} jumps={jumps} />
      <FirstPersonArms room={room} colour={colour} motion={motion} />
      {view && <Holdables room={room} view={view} />}
      {phaseView && <Throwables room={room} phase={phaseView.phase} ground={ground} />}
      {view?.phase === 'actions' && <SummitReads room={room} view={view} ground={ground} player={player} />}
      <StationTracker player={player} />
      <AimRay player={player} />
      <GrabKeys room={room} />
      <Probes probes={probes} />
      {import.meta.env.DEV && <StudyCamera ground={ground} />}
      {recipe.smoke && <Smoke />}
      {recipe.oneTagOverlay && <PoseNameTags />}
      <Particles />
      <Motions room={room} ground={ground} />
      <InkHull ink={recipe.ink} over={covers.draw} />
    </>
  );
}
