import { useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import { Quaternion, Vector3 } from 'three';
import { useClientStore } from '../../app/clientStore';
import type { MutablePose } from '../../net/interpolate';
import type { RoomClient } from '../../net/room';
import type { PlayerId } from '../../retro/types';
import { fromBody, HOLD, type BodyPose, type ToyKind } from '../../toys/model';
import { ridingFeet } from '../RemotePlayers';
import { firstPersonAnchor } from '../camera/Hands';
import type { Vec3 } from '../vec3';
import { heldItems, restItem, type HeldKind } from '../character/hold';
import { heldViewPoint, VIEW_SCALE } from './heldView';
import { facing } from './turn';

export interface HandHold {
  readonly point: Vec3;
  /** The item's own turn, before any the kind rests at. */
  readonly turn: Quaternion;
}
export interface HolderHand extends HandHold {
  readonly scale: number;
}

/** Where a body standing at `p` holds something this frame: as posed, or as a still body would before its first pose. */
export function inHands(p: BodyPose, holder: PlayerId, kind: HeldKind): HandHold {
  const posed = heldItems.get(holder);
  const { at, turn } = posed?.kind === kind ? posed : restItem(kind);
  return { point: fromBody(p, at), turn: facing(p.ry).multiply(turn) };
}

const ABOUT_FACE = facing(Math.PI);

/** Where first-person hands show something this frame, `anchorOf` in camera space, or null out of first person. */
export function useViewHand(anchorOf: () => Vec3 | null): () => Vec3 | null {
  const camera = useThree((s) => s.camera);
  return useMemo(() => {
    const forward = new Vector3();
    const up = new Vector3();
    return () => {
      const anchor = useClientStore.getState().cameraMode === 'first' ? anchorOf() : null;
      if (!anchor) return null;
      camera.getWorldDirection(forward);
      up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      return heldViewPoint(camera.position, forward, up, anchor);
    };
  }, [camera, anchorOf]);
}

/** Where and how a holder's item is drawn this frame, or null while their body is not drawn. */
export function useHolderHand(room: RoomClient): (holder: PlayerId, kind: ToyKind) => HolderHand | null {
  const camera = useThree((s) => s.camera);
  const viewHand = useViewHand(firstPersonAnchor);
  return useMemo(() => {
    const pose: MutablePose = { x: 0, y: 0, z: 0, ry: 0, moving: false };
    const toyIn = (p: BodyPose, holder: PlayerId, kind: ToyKind): HolderHand => ({ ...inHands(p, holder, kind), scale: HOLD[kind].scale });
    const base: MutablePose = { x: 0, y: 0, z: 0, ry: 0, moving: false };
    const remote = (holder: PlayerId, kind: ToyKind): HolderHand | null => {
      const now = performance.now();
      if (!room.sampleRemote(holder, now, pose)) return null;
      return toyIn({ ...pose, ...ridingFeet(room, holder, now, base) }, holder, kind);
    };
    return (holder, kind) => {
      if (holder !== room.getView().you) return remote(holder, kind);
      const point = viewHand();
      if (point) return { point, turn: kind === 'card' ? new Quaternion() : camera.quaternion.clone().multiply(ABOUT_FACE), scale: VIEW_SCALE[kind] };
      const local = room.localPose();
      return local ? toyIn(local, holder, kind) : null;
    };
  }, [room, camera, viewHand]);
}
