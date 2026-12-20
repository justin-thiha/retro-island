import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Color, Object3D, Vector3, type InstancedMesh } from 'three';
import { useClientStore } from '../../app/clientStore';
import type { MutablePose } from '../../net/interpolate';
import type { RoomClient } from '../../net/room';
import type { ToyState, ToyStore } from '../../net/toys';
import type { PlayerView } from '../../retro/project';
import type { CardId, PlayerId } from '../../retro/types';
import { FLIGHT_CAP_MS, GRAVITY } from '../../toys/arc';
import { HAND_OFFSET, handPoint, KINDS, spotAt, type Spot, type ToyRef } from '../../toys/model';
import { markInteractableInstances } from '../aim';
import { COLUMN_ROLE, PALETTE } from '../look/palette';
import { cardAccent, cardBody } from '../look/shapes';
import { toonMaterial } from '../look/toon';
import { cubePainter } from '../stations/cubeColour';
import { HELD_VIEW_SCALE, heldViewPoint } from './heldView';
import { firstPersonAnchor } from '../camera/Hands';
import { LIFT, THROW_SPEED } from './intent';
import { BLOCK_SIZE } from '../stations/layout';
import type { Vec3 } from '../vec3';
import { carriedCards, nextChange } from './intent';

export interface ToyDraw {
  readonly toy: Extract<ToyRef, { kind: 'card' }>;
  readonly at: Exclude<Spot['at'], 'gone'>;
  readonly holder: PlayerId | null;
  readonly point: Vec3 | null;
  readonly scale: number;
}

export interface ToysDevSnapshot {
  readonly on: boolean | null;
  readonly carried: ToyState['carried'];
  readonly drawn: readonly ToyDraw[];
  readonly rules: typeof DEV_RULES;
}

declare global {
  interface Window {
    __toys?: () => ToysDevSnapshot;
  }
}

const DEV_RULES = { gravity: GRAVITY, capMs: FLIGHT_CAP_MS, speed: THROW_SPEED, lift: LIFT, hand: HAND_OFFSET, lingerMs: KINDS.card.lingerMs };

const NONE: ToyState = { on: null, carried: [], riders: new Map() };
const CAPACITY = 32;
const SCALE = 0.55;
const BODY = cardBody(BLOCK_SIZE);
const BAND = cardAccent(BLOCK_SIZE, true);

export function useCarriedCards(toys: ToyStore | null): ReadonlySet<CardId> {
  const state = useSyncExternalStore(toys?.subscribe ?? noSubscribe, toys?.get ?? none);
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const at = nextChange(state, performance.now());
    if (at === null) return;
    const t = setTimeout(() => setNow(performance.now()), Math.max(0, at - performance.now()) + 1);
    return () => clearTimeout(t);
  }, [state, now]);
  return useMemo(() => carriedCards(state, Math.max(now, performance.now())), [state, now]);
}

const noSubscribe = () => () => {};
const none = () => NONE;

export function Holdables({ room, view }: { room: RoomClient; view: PlayerView }) {
  const moving = useRef<InstancedMesh>(null);
  const movingBand = useRef<InstancedMesh>(null);
  const lying = useRef<InstancedMesh>(null);
  const lyingBand = useRef<InstancedMesh>(null);
  const drawn = useRef<ToyDraw[]>([]);
  const toys = room.getView().retro?.toys ?? null;
  const cards = useMemo(() => new Map(view.cards.map((c) => [c.id, c])), [view.cards]);
  const paint = useMemo(() => cubePainter(view), [view]);
  const camera = useThree((s) => s.camera);
  const scratch = useMemo(
    () => ({ o: new Object3D(), c: new Color(), forward: new Vector3(), up: new Vector3(), pose: { x: 0, y: 0, z: 0, ry: 0, moving: false } as MutablePose }),
    [],
  );

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    window.__toys = () => {
      const state = toys?.get() ?? NONE;
      return { on: state.on, carried: state.carried, drawn: drawn.current, rules: DEV_RULES };
    };
    return () => {
      delete window.__toys;
    };
  }, [toys]);

  useFrame(() => {
    const now = performance.now();
    const state = toys?.get() ?? NONE;
    const list: ToyDraw[] = [];
    for (const carry of state.carried) {
      const spot = spotAt(carry, now);
      if (spot.at === 'gone') continue;
      if (spot.at === 'hand') list.push({ toy: carry.toy, at: 'hand', holder: spot.holder, ...holderHand(spot.holder) });
      else list.push({ toy: carry.toy, at: spot.at, holder: null, point: spot.point, scale: SCALE });
    }
    drawn.current = list;
    write(moving.current, movingBand.current, list.filter((d) => d.at !== 'ground'), false);
    write(lying.current, lyingBand.current, list.filter((d) => d.at === 'ground'), true);
  });

  function holderHand(holder: PlayerId): Pick<ToyDraw, 'point' | 'scale'> {
    if (holder === room.getView().you) {
      const anchor = useClientStore.getState().cameraMode === 'first' ? firstPersonAnchor() : null;
      if (anchor) {
        const forward = camera.getWorldDirection(scratch.forward);
        const up = scratch.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
        return { point: heldViewPoint(camera.position, forward, up, anchor), scale: HELD_VIEW_SCALE };
      }
      const local = room.localPose();
      return { point: local ? handPoint(local) : null, scale: SCALE };
    }
    return { point: room.sampleRemote(holder, performance.now(), scratch.pose) ? handPoint(scratch.pose) : null, scale: SCALE };
  }

  /** One carried cube per instance: the body painted as on the island (T49), the band in its column. */
  function write(mesh: InstancedMesh | null, band: InstancedMesh | null, list: readonly ToyDraw[], aimable: boolean) {
    if (!mesh || !band) return;
    const { o, c } = scratch;
    let n = 0;
    for (const d of list) {
      if (!d.point || n >= CAPACITY) continue;
      o.position.set(d.point.x, d.point.y + (d.at === 'ground' ? (BLOCK_SIZE * d.scale) / 2 : 0), d.point.z);
      o.scale.setScalar(d.scale);
      o.updateMatrix();
      mesh.setMatrixAt(n, o.matrix);
      band.setMatrixAt(n, o.matrix);
      const card = cards.get(d.toy.id);
      mesh.setColorAt(n, c.set(paint({ id: d.toy.id, author: card?.author })));
      band.setColorAt(n, c.set(card ? PALETTE[COLUMN_ROLE[card.column]] : PALETTE.card));
      n++;
    }
    for (const m of [mesh, band]) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere();
    }
    const ids = list.filter((d) => d.point).map((d) => d.toy.id);
    if (aimable) markInteractableInstances(mesh, 'card', ids);
    else mesh.userData = { ...mesh.userData, ids };
  }

  return (
    <>
      <instancedMesh ref={moving} name="cards-carried" args={[BODY, toonMaterial('white'), CAPACITY]} count={0} frustumCulled={false} />
      <instancedMesh ref={movingBand} args={[BAND, toonMaterial('white'), CAPACITY]} count={0} frustumCulled={false} />
      <instancedMesh ref={lying} name="cards-lying" args={[BODY, toonMaterial('white'), CAPACITY]} count={0} />
      <instancedMesh ref={lyingBand} args={[BAND, toonMaterial('white'), CAPACITY]} count={0} />
    </>
  );
}
