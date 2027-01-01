// The two wrap-up reads in the world (T84): a flag held up at an action, and five stones to
// rate the retro on. What anyone else can see is where a player stands, which their body shows
// already. A held flag is blank on every screen but its holder's, voted or not, and each browser
// numbers the stones in an order of its own.

import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  BoxGeometry, CanvasTexture, CylinderGeometry, MeshBasicMaterial, Object3D, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3,
  type BufferGeometry, type Group, type InstancedMesh, type Mesh,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import character from '../../../art/house-head/spec.json';
import look from '../../../art/island/look.json';
import { useClientStore } from '../../app/clientStore';
import type { MutablePose } from '../../net/interpolate';
import type { RoomClient } from '../../net/room';
import type { PlayerView } from '../../retro/project';
import { shuffle } from '../../retro/rules';
import { SCORES, type PlayerId, type Score } from '../../retro/types';
import { firstPersonMitten } from '../camera/Hands';
import { flagRaisers } from '../character/hold';
import type { Ground } from '../ground/ground';
import { noInk } from '../look/InkHull';
import { place } from '../look/KitInstances';
import { DEPTH } from '../look/meshKind';
import { LOOK, PALETTE, type PaletteRole } from '../look/palette';
import { paintedParts } from '../look/shapes';
import { toonMaterial } from '../look/toon';
import type { PlayerState } from '../player/controller';
import { drawnFeet } from '../RemotePlayers';
import { cssFont } from '../sheetLayout';
import { inHands, useViewHand } from '../toys/holderHand';
import { facing } from '../toys/turn';
import { capacityFor, useInstances } from './instances';
import { flags, type Flag } from './layout';
import { clothTurn, spotAt, stand, STONES, stoneTop, type Standing } from './wrapUp';

const STONE = look.stations.summit.stones;
const HELD = look.stations.summit.heldFlag;
/** The held flag's size between the player's own first-person hands. */
const VIEW_SCALE = 0.5;
/** The pole over a body's grip, tall enough to fly the cloth clear of the roof. */
const BODY_ABOVE = character.hold.flag.above;
/** The cloth stands out to the body's right, away from its head. */
const OUTWARD = facing(Math.PI);

const CELL = 128;
let digits: MeshBasicMaterial | null = null;
/** The numbers 1 to 5 side by side on a clear ground, in the outline ink. */
function digitMaterial(): MeshBasicMaterial {
  if (digits) return digits;
  const canvas = document.createElement('canvas');
  canvas.width = CELL * SCORES.length;
  canvas.height = CELL;
  const g = canvas.getContext('2d')!;
  g.fillStyle = LOOK.outline.colour;
  g.font = cssFont({ size: CELL * 0.875, bold: true });
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const [i, n] of SCORES.entries()) g.fillText(String(n), (i + 0.5) * CELL, CELL * 0.55);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  return (digits = new MeshBasicMaterial({ map, transparent: true, toneMapped: false }));
}

/** A square showing one number of the digit texture. */
function digitPlane(n: Score, size: number): PlaneGeometry {
  const plane = new PlaneGeometry(size, size);
  const uv = plane.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setX(i, (SCORES.indexOf(n) + uv.getX(i)) / SCORES.length);
  return plane;
}

const SLAB = new CylinderGeometry(STONE.radius, STONE.radius, STONE.height, 18);
const FLAT = toonMaterial('white', { kind: 'tinted' });

/** This page load's own order of the numbers, so where someone stands says nothing on another screen. Never sent, and nothing shared goes into it. */
const ORDER = shuffle(SCORES, Math.random);

function Stones({ mine, ground }: { mine: Score | null; ground: Ground }) {
  const slabs = useRef<InstancedMesh>(null);
  const stones = useMemo(() => STONES.map((s, i) => ({ ...s, y: stoneTop(s, ground.heightAt), score: ORDER[i]! })), [ground]);
  // One mesh, since each would otherwise be a draw of its own and split the room's smoke around it.
  const digits = useMemo(() => mergeGeometries(stones.map((s) => digitPlane(s.score, STONE.digit).rotateX(-Math.PI / 2).applyMatrix4(place(s.x, s.y + 0.01, s.z, s.yaw))))!, [stones]);
  useEffect(() => () => digits.dispose(), [digits]);
  const { stone, chosen } = STONE.roles as Record<keyof typeof STONE.roles, PaletteRole>;
  useInstances(slabs, stones, {
    lift: -STONE.height / 2,
    colour: (s) => PALETTE[s.score === mine ? chosen : stone],
    tag: (m) => (m.userData.stones = stones.map((s) => ({ score: s.score, x: s.x, z: s.z, chosen: s.score === mine }))),
  });
  return (
    <group dispose={null}>
      <instancedMesh ref={slabs} name="rating-stones" args={[SLAB, FLAT, STONES.length]} customDepthMaterial={DEPTH.tinted} castShadow receiveShadow />
      <mesh name="stone-digits" geometry={digits} material={digitMaterial()} onUpdate={noInk} />
    </group>
  );
}

/** A flag about its grip, its pole reaching `above` over it. */
function heldFlag(above: number): BufferGeometry {
  return paintedParts([
    [new CylinderGeometry(HELD.pole.radius, HELD.pole.radius, HELD.pole.below + above, 6).translate(0, (above - HELD.pole.below) / 2, 0), HELD.roles.pole as PaletteRole],
    [new BoxGeometry(HELD.cloth.width, HELD.cloth.height, HELD.cloth.depth).translate(HELD.cloth.width / 2, above - HELD.cloth.height / 2, 0), HELD.roles.cloth as PaletteRole],
  ]);
}
const VIEW_FLAG = heldFlag(HELD.pole.above);
const BODY_FLAG = heldFlag(BODY_ABOVE);
/** The numbers on both faces of the cloth, hung from the top of a pole. */
const HELD_DIGITS = new Map(SCORES.map((n) => {
  const face = () => digitPlane(n, HELD.digit).translate(0, -HELD.cloth.height / 2, HELD.cloth.depth / 2 + 0.005);
  return [n, mergeGeometries([face(), face().rotateY(Math.PI)]).translate(HELD.cloth.width / 2, 0, 0)];
}));
const PAINTED = toonMaterial('white', { vertexColors: true });
const PAINTED_INSTANCES = toonMaterial('white', { vertexColors: true, kind: 'instanced' });

/** A flag in the right hand of everyone who stands at an action's, drawn from where they stand and nothing else. */
function HeldFlags({ room, poles, rating }: { room: RoomClient; poles: readonly Flag[]; rating: boolean }) {
  const others = useRef<InstancedMesh>(null);
  const own = useRef<Group>(null);
  const cloth = useRef<Mesh>(null);
  const turned = useRef<number | null>(null);
  const number = useRef<Mesh>(null);
  const camera = useThree((s) => s.camera);
  const viewHand = useViewHand(firstPersonMitten);
  const { o, toCamera, swing } = useMemo(() => ({ o: new Object3D(), toCamera: new Vector3(), swing: new Quaternion() }), []);
  const pose = useMemo<MutablePose>(() => ({ x: 0, y: 0, z: 0, ry: 0, moving: false }), []);
  const capacity = capacityFor(room.getView().players.size);

  useEffect(() => () => flagRaisers.clear(), []);

  useFrame(() => {
    flagRaisers.clear();
    const { you, players, retro } = room.getView();
    const carried = retro?.toys.get().carried ?? [];
    const handsFull = (id: PlayerId) => carried.some((c) => c.at === 'held' && c.holder === id);

    const mesh = others.current;
    if (mesh) {
      const now = performance.now();
      const holders: PlayerId[] = [];
      for (const id of players.keys()) {
        // The feet as drawn, which put a rider on top of their stack.
        const feet = drawnFeet.get(id);
        if (id === you || !feet || holders.length === capacity || handsFull(id)) continue;
        if (spotAt(feet, poles, rating)?.at !== 'flag' || !room.sampleRemote(id, now, pose)) continue;
        flagRaisers.add(id);
        const { point, turn } = inHands({ ...feet, ry: pose.ry }, id, 'flag');
        o.position.set(point.x, point.y, point.z);
        o.quaternion.copy(turn).multiply(OUTWARD);
        o.updateMatrix();
        mesh.setMatrixAt(holders.length, o.matrix);
        holders.push(id);
      }
      mesh.count = holders.length;
      mesh.visible = holders.length > 0;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.userData.holders = holders;
    }

    const flag = own.current;
    if (!flag) return;
    // Published by the tracker below, earlier in this same frame.
    const spot = useClientStore.getState().wrapUp;
    const holding = you !== null && spot?.at === 'flag' && !handsFull(you);
    if (holding) flagRaisers.add(you);
    const inView = holding ? viewHand() : null;
    const body = holding && !inView ? room.localPose() : null;
    const grip = body && inHands(body, you!, 'flag');
    const hand = inView ?? grip?.point;
    flag.visible = hand !== undefined;
    if (!grip) turned.current = null;
    if (!hand || spot?.at !== 'flag') return;
    const score = retro?.view().confidence.mine[spot.action] ?? null;
    flag.userData.score = score;
    number.current!.visible = score !== null;
    if (score !== null) number.current!.geometry = HELD_DIGITS.get(score)!;
    cloth.current!.geometry = grip ? BODY_FLAG : VIEW_FLAG;
    number.current!.position.y = grip ? BODY_ABOVE : HELD.pole.above;
    flag.position.set(hand.x, hand.y, hand.z);
    flag.quaternion.copy(grip ? grip.turn : camera.quaternion);
    if (grip) {
      // Seen from outside, the cloth turns about its pole to show the holder's own number to the holder's camera.
      toCamera.copy(camera.position).sub(flag.position).applyQuaternion(swing.copy(grip.turn).invert());
      turned.current = clothTurn(toCamera.x, toCamera.z, turned.current);
      flag.quaternion.multiply(facing(turned.current));
    }
    flag.scale.setScalar(inView ? VIEW_SCALE : 1);
    // After the first-person hands (0.5) and before the render (InkHull, 1), so it never lags the hand.
  }, 0.6);

  return (
    <group dispose={null}>
      <instancedMesh key={capacity} ref={others} name="held-flags" args={[BODY_FLAG, PAINTED_INSTANCES, capacity]} count={0} customDepthMaterial={DEPTH.instanced} castShadow />
      <group ref={own} name="own-flag" visible={false}>
        <mesh ref={cloth} geometry={VIEW_FLAG} material={PAINTED} frustumCulled={false} />
        <mesh ref={number} visible={false} geometry={HELD_DIGITS.get(1)!} material={digitMaterial()} frustumCulled={false} onUpdate={noInk} />
      </group>
    </group>
  );
}

/** Mounted through Agree actions: draws whichever read is open, and publishes which flag or stone the player is at. */
export function SummitReads({ room, view, ground, player }: { room: RoomClient; view: PlayerView; ground: Ground; player: RefObject<PlayerState> }) {
  const voting = view.confidence.kind === 'open';
  const rating = view.rating.kind === 'open';
  const poles = useMemo(() => (voting ? flags(view, ground.heightAt) : []), [voting, view, ground]);
  const standing = useRef<Standing | null>(null);
  useEffect(() => () => useClientStore.getState().setWrapUp(null), []);

  useFrame((_, dt) => {
    const { position, mode } = player.current;
    const spot = spotAt(position, poles, rating);
    if (rating) {
      const { now, counts } = stand(standing.current, mode.kind, spot?.at === 'stone' ? spot.index : null, dt);
      standing.current = now;
      const score = counts ? ORDER[now!.stone!]! : null;
      const retro = room.getView().retro;
      if (score !== null && retro && retro.view().rating.mine !== score) void retro.dispatch({ type: 'rating/give', score });
    }
    useClientStore.getState().setWrapUp(spot?.at === 'stone' ? { at: 'stone', score: ORDER[spot.index]! } : spot);
  });

  return (
    <>
      {rating && <Stones mine={view.rating.mine} ground={ground} />}
      {voting && poles.length > 0 && <HeldFlags room={room} poles={poles} rating={rating} />}
    </>
  );
}
