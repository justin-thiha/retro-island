import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { useFrame } from '@react-three/fiber';
import { Object3D, type InstancedMesh, type Quaternion } from 'three';
import type { RoomClient } from '../../net/room';
import type { ToyStore } from '../../net/toys';
import type { Phase } from '../../retro/types';
import { type Carry, PLANE_IDS, spotAt, type ToyRef } from '../../toys/model';
import { markInteractable, markInteractableInstances } from '../aim';
import { onGround } from '../fx/burst';
import { strike } from '../fx/impact';
import type { Ground } from '../ground/ground';
import { DEPTH } from '../look/meshKind';
import { beachBall, paperPlane, planeCrate } from '../look/throwables';
import { toonMaterial } from '../look/toon';
import { reducedMotion } from '../../app/motion';
import type { Vec3 } from '../vec3';
import { ballLands, hearOfBall, type BallFlight } from './ballFlight';
import { thrownScale } from './heldView';
import type { ToyDraw } from './Holdables';
import { useHolderHand, type HolderHand } from './holderHand';
import { ballHome, crateHome, planeHome } from './home';
import { CRATE } from './intent';
import { ballAtRest, ballInAir, GROUND_LIFT, PLANE_HOME, planeInAir, planeOnGround } from './turn';

type Throwable = Exclude<ToyRef, { kind: 'card' }>;
type Thrown = Extract<Carry, { at: 'thrown' }>;
interface Placed extends ToyDraw {
  readonly toy: Throwable;
  readonly turn: Quaternion;
  /** How far above `point` it is drawn, so it comes to rest on the ground rather than half in it. */
  readonly lift: number;
}

const BALL_REF: Throwable = { kind: 'ball', id: 'ball' };
const PLANE_REFS: readonly Throwable[] = PLANE_IDS.map((id) => ({ kind: 'plane', id }));
const SHAPES = { ball: beachBall(), plane: paperPlane(), crate: planeCrate() };
const INSTANCED = toonMaterial('white', { vertexColors: true, kind: 'instanced' });
const PLAIN = toonMaterial('white', { vertexColors: true });

/** The ball and every plane as drawn this frame, at home included. Empty while throwables is off. */
export const drawnThrowables: { current: readonly ToyDraw[] } = { current: [] };

/** The beach ball, the paper planes and their crate (T70), while the throwables extra is on. */
export function Throwables({ room, phase, ground }: { room: RoomClient; phase: Phase; ground: Ground }) {
  const toys = room.getView().retro?.toys ?? null;
  const on = useSyncExternalStore(toys?.subscribe ?? noSubscribe, () => toys?.get().extras?.throwables ?? false);
  return toys && on ? <Toys room={room} toys={toys} phase={phase} ground={ground} /> : null;
}

const noSubscribe = () => () => {};

function Toys({ room, toys, phase, ground }: { room: RoomClient; toys: ToyStore; phase: Phase; ground: Ground }) {
  const ball = useRef<InstancedMesh>(null);
  const planes = useRef<InstancedMesh>(null);
  const handOf = useHolderHand(room);
  const homes = useMemo(
    () => ({
      crate: crateHome(ground.heightAt),
      ball: ballHome(phase, ground.heightAt),
      planes: new Map<string, Vec3>(PLANE_IDS.map((id) => [id, planeHome(id, ground.heightAt)])),
    }),
    [ground, phase],
  );
  const o = useMemo(() => new Object3D(), []);
  const flight = useRef<BallFlight | null>(null);

  useEffect(() => {
    const hear = () => (flight.current = hearOfBall(flight.current, toys.get().carried.find((c) => c.toy.kind === 'ball'), performance.now()));
    hear();
    return toys.subscribe(hear);
  }, [toys]);

  useEffect(() => {
    const meshes = [ball.current, planes.current];
    return () => {
      drawnThrowables.current = [];
      for (const m of meshes) m?.dispose();
    };
  }, []);

  useFrame(() => {
    const now = performance.now();
    const carried = toys.get().carried;
    const at = (toy: Throwable): Placed | null => {
      const carry = carried.find((c) => c.toy.kind === toy.kind && c.toy.id === toy.id);
      const spot = carry && spotAt(carry, now);
      if (!carry || !spot || spot.at === 'gone') return atHome(toy);
      if (carry.at === 'held') {
        const hand = handOf(carry.holder, toy.kind);
        return hand && { toy, at: 'hand', holder: carry.holder, ...inHand(toy, hand) };
      }
      return { toy, at: spot.at, holder: null, point: 'point' in spot ? spot.point : null, scale: thrownScale(toy.kind, 1, now - carry.thrownAt), ...thrownTurn(toy, carry, now) };
    };
    const balls = [BALL_REF].flatMap((toy) => at(toy) ?? []);
    const flock = PLANE_REFS.flatMap((toy) => at(toy) ?? []);
    if (import.meta.env.DEV) drawnThrowables.current = [...balls, ...flock].map(({ toy, at, holder, point, scale }) => ({ toy, at, holder, point, scale }));
    write(ball.current, balls);
    write(planes.current, flock);
    if (!flight.current?.due) return;
    const down = ballLands(flight.current, now);
    flight.current = down.flight;
    if (down.at) strike('impactBall', onGround(ground.heightAt, down.at.x, down.at.z));
  });

  function atHome(toy: Throwable): Placed {
    return toy.kind === 'ball'
      ? { toy, at: 'home', holder: null, point: homes.ball, scale: 1, turn: ballAtRest(), lift: 0 }
      : { toy, at: 'home', holder: null, point: homes.planes.get(toy.id)!, scale: 1, turn: PLANE_HOME, lift: 0 };
  }

  function write(mesh: InstancedMesh | null, list: readonly Placed[]) {
    if (!mesh) return;
    list.forEach((d, i) => {
      o.position.set(d.point!.x, d.point!.y + d.lift, d.point!.z);
      o.quaternion.copy(d.turn);
      o.scale.setScalar(d.scale);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    });
    mesh.count = list.length;
    mesh.instanceMatrix.needsUpdate = true;
    // Raycasts and culling both read it, and the toys move.
    mesh.computeBoundingSphere();
    const kind = list[0]?.toy.kind;
    if (kind) markInteractableInstances(mesh, kind, list.map(aimId));
  }

  return (
    // Unmounting would otherwise dispose the shapes and the materials other meshes share.
    <group dispose={null}>
      <instancedMesh ref={ball} name="throwable-ball" args={[SHAPES.ball, INSTANCED, 1]} count={0} customDepthMaterial={DEPTH.instanced} castShadow receiveShadow />
      <instancedMesh ref={planes} name="throwable-planes" args={[SHAPES.plane, INSTANCED, PLANE_IDS.length]} count={0} customDepthMaterial={DEPTH.instanced} castShadow receiveShadow />
      <mesh
        name="throwable-crate"
        geometry={SHAPES.crate}
        material={PLAIN}
        position={[homes.crate.x, homes.crate.y, homes.crate.z]}
        onUpdate={(m) => markInteractable(m, { kind: 'plane', id: CRATE })}
        castShadow
        receiveShadow
      />
    </group>
  );
}

/** Nothing in a hand or in the air can be aimed at. */
function aimId({ toy, at }: Placed): string | null {
  if (at === 'ground') return toy.id;
  if (at === 'home') return toy.kind === 'plane' ? CRATE : toy.id;
  return null;
}

function inHand(toy: Throwable, hand: HolderHand): Pick<Placed, 'point' | 'scale' | 'turn' | 'lift'> {
  const turn = toy.kind === 'ball' ? hand.turn.clone().multiply(ballAtRest()) : hand.turn;
  return { point: hand.point, scale: hand.scale, turn, lift: 0 };
}

function thrownTurn(toy: Throwable, carry: Thrown, now: number): Pick<Placed, 'turn' | 'lift'> {
  const { ms } = carry.landing;
  const age = Math.min(Math.max(0, now - carry.thrownAt), ms);
  const lift = GROUND_LIFT[toy.kind] * (ms > 0 ? age / ms : 1);
  if (toy.kind === 'ball') return { turn: reducedMotion() ? ballAtRest() : ballInAir(carry.throw, age), lift };
  return { turn: age < ms ? planeInAir(carry.throw, age) : planeOnGround(carry.throw), lift };
}
