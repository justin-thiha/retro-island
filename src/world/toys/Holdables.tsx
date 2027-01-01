import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useFrame } from '@react-three/fiber';
import { Color, Object3D, Quaternion, type InstancedMesh } from 'three';
import type { RoomClient } from '../../net/room';
import type { ToyState, ToyStore } from '../../net/toys';
import type { PlayerView } from '../../retro/project';
import type { CardId, PlayerId } from '../../retro/types';
import { FLIGHT_CAP_MS, GRAVITY, island } from '../../toys/arc';
import { handPoint, HOLD, KINDS, spotAt, throwStart, type BodyPose, type Spot, type ToyKind, type ToyRef } from '../../toys/model';
import { markInteractableInstances } from '../aim';
import { PALETTE, roleOf } from '../look/palette';
import { cardAccent, cardBody } from '../look/shapes';
import { toonMaterial } from '../look/toon';
import { cubePainter } from '../stations/cubeColour';
import { thrownScale } from './heldView';
import { useHolderHand } from './holderHand';
import { LIFT, THROW_SPEED } from './intent';
import { BLOCK_SIZE } from '../stations/layout';
import type { Vec3 } from '../vec3';
import { carriedCards, nextChange } from './intent';
import { drawnThrowables } from './Throwables';

export interface ToyDraw {
  readonly toy: ToyRef;
  /** `home` is a ball or plane where it rests. A card at home is drawn by its tower, not here. */
  readonly at: Exclude<Spot['at'], 'gone'> | 'home';
  readonly holder: PlayerId | null;
  readonly point: Vec3 | null;
  readonly scale: number;
}

export interface ToysDevSnapshot {
  readonly extras: ToyState['extras'];
  readonly carried: ToyState['carried'];
  readonly drawn: readonly ToyDraw[];
  readonly rules: typeof DEV_RULES;
}

type CardDraw = ToyDraw & { readonly toy: Extract<ToyRef, { kind: 'card' }>; readonly turn: Quaternion };

declare global {
  interface Window {
    __toys?: () => ToysDevSnapshot;
    /** The app's own hand and throw points for a standing body, for the verify harness. */
    __hold?: { handPoint: typeof handPoint; throwStart: (pose: BodyPose, kind: ToyKind) => Vec3; scale: Record<ToyKind, number> };
  }
}

const DEV_RULES = { gravity: GRAVITY, capMs: FLIGHT_CAP_MS, speed: THROW_SPEED, lift: LIFT, lingerMs: KINDS.card.lingerMs };

const NONE: ToyState = { extras: null, carried: [], riders: new Map(), reactions: null };
const CAPACITY = 32;
const SCALE = 0.55;
const UPRIGHT = new Quaternion();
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
  const drawn = useRef<CardDraw[]>([]);
  const toys = room.getView().retro?.toys ?? null;
  const cards = useMemo(() => new Map(view.cards.map((c) => [c.id, c])), [view.cards]);
  const paint = useMemo(() => cubePainter(view), [view]);
  const handOf = useHolderHand(room);
  const scratch = useMemo(() => ({ o: new Object3D(), c: new Color() }), []);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    window.__toys = () => {
      const state = toys?.get() ?? NONE;
      return { extras: state.extras, carried: state.carried, drawn: [...drawn.current.map(({ turn: _, ...d }) => d), ...drawnThrowables.current], rules: DEV_RULES };
    };
    window.__hold = {
      handPoint,
      throwStart: (pose, kind) => throwStart(pose, kind, island),
      scale: { card: HOLD.card.scale, ball: HOLD.ball.scale, plane: HOLD.plane.scale },
    };
    return () => {
      delete window.__toys;
      delete window.__hold;
    };
  }, [toys]);

  useFrame(() => {
    const now = performance.now();
    const state = toys?.get() ?? NONE;
    const list: CardDraw[] = [];
    for (const carry of state.carried) {
      const { toy } = carry;
      if (toy.kind !== 'card') continue;
      const spot = spotAt(carry, now);
      if (spot.at === 'gone') continue;
      if (spot.at === 'hand') {
        const hand = handOf(spot.holder, 'card');
        list.push({ toy, at: 'hand', holder: spot.holder, point: hand?.point ?? null, scale: hand?.scale ?? SCALE, turn: hand?.turn ?? UPRIGHT });
      } else {
        const age = carry.at === 'thrown' ? now - carry.thrownAt : Infinity;
        list.push({ toy, at: spot.at, holder: null, point: spot.point, scale: thrownScale('card', SCALE, age), turn: UPRIGHT });
      }
    }
    drawn.current = list;
    write(moving.current, movingBand.current, list.filter((d) => d.at !== 'ground'), false);
    write(lying.current, lyingBand.current, list.filter((d) => d.at === 'ground'), true);
  });

  /** One carried cube per instance: the body painted as on the island (T49), the band in its column. */
  function write(mesh: InstancedMesh | null, band: InstancedMesh | null, list: readonly CardDraw[], aimable: boolean) {
    if (!mesh || !band) return;
    const { o, c } = scratch;
    let n = 0;
    for (const d of list) {
      if (!d.point || n >= CAPACITY) continue;
      o.position.set(d.point.x, d.point.y + (d.at === 'ground' ? (BLOCK_SIZE * d.scale) / 2 : 0), d.point.z);
      o.quaternion.copy(d.turn);
      o.scale.setScalar(d.scale);
      o.updateMatrix();
      mesh.setMatrixAt(n, o.matrix);
      band.setMatrixAt(n, o.matrix);
      const card = cards.get(d.toy.id);
      mesh.setColorAt(n, c.set(paint({ id: d.toy.id, author: card?.author })));
      band.setColorAt(n, c.set(card ? PALETTE[roleOf(view.format, card.column)] : PALETTE.card));
      n++;
    }
    for (const m of [mesh, band]) {
      m.count = n;
      m.visible = n > 0;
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
      <instancedMesh ref={moving} name="cards-carried" args={[BODY, toonMaterial('white', { kind: 'tinted' }), CAPACITY]} count={0} frustumCulled={false} />
      <instancedMesh ref={movingBand} args={[BAND, toonMaterial('white', { kind: 'tinted' }), CAPACITY]} count={0} frustumCulled={false} />
      <instancedMesh ref={lying} name="cards-lying" args={[BODY, toonMaterial('white', { kind: 'tinted' }), CAPACITY]} count={0} />
      <instancedMesh ref={lyingBand} args={[BAND, toonMaterial('white', { kind: 'tinted' }), CAPACITY]} count={0} />
    </>
  );
}
