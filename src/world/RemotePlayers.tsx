import { Suspense, useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import type { MutablePose } from '../net/interpolate';
import type { Player } from '../net/protocol';
import { useRoomView, type RoomClient } from '../net/room';
import { HouseHead } from './character/HouseHead';
import { sameMotion, STILL, trackRemote, type Motion, type RemoteTracker } from './character/locomotion';
import { PRESETS } from './character/preset';
import type { Ground } from './ground/ground';
import type { PlayerId } from '../retro/types';
import { riderFeet } from './toys/bodies';

/** Every remote body's feet as drawn this frame, riders on their stacks; read by the T41 dev hook and the grab aim. */
export const drawnFeet = new Map<PlayerId, { x: number; y: number; z: number }>();

/** One house-head per roster entry except you. Re-renders only when the roster changes. */
export function RemotePlayers({ room, ground }: { room: RoomClient; ground: Ground }) {
  const { you, players } = useRoomView(room);
  return [...players.values()]
    .filter((p) => p.id !== you)
    .map((p) => <RemotePlayer key={p.id} room={room} ground={ground} player={p} />);
}

function RemotePlayer({ room, ground, player }: { room: RoomClient; ground: Ground; player: Player }) {
  const group = useRef<Group>(null);
  const pose = useRef<MutablePose>({ x: 0, y: 0, z: 0, ry: 0, moving: false });
  const base = useRef<MutablePose>({ x: 0, y: 0, z: 0, ry: 0, moving: false });
  const tracker = useRef<RemoteTracker | null>(null);
  const [motion, setMotion] = useState<Motion>(STILL);
  useEffect(() => () => void drawnFeet.delete(player.id), [player.id]);

  useFrame((_, delta) => {
    const g = group.current;
    if (!g) return;
    const p = pose.current;
    const now = performance.now();
    g.visible = room.sampleRemote(player.id, now, p);
    g.position.set(p.x, p.y, p.z);
    g.rotation.y = p.ry;
    if (!g.visible) {
      drawnFeet.delete(player.id);
      return;
    }
    // T41: a rider is drawn on its base as this client draws the base, so the stack stays rigid.
    const { you, retro } = room.getView();
    const riders = retro?.toys.get().riders;
    if (riders?.has(player.id)) {
      const feetOf = (id: PlayerId) => {
        if (id === you) return room.localPose();
        return room.sampleRemote(id, now, base.current) ? base.current : null;
      };
      const feet = riderFeet(riders, player.id, feetOf);
      if (feet) g.position.set(feet.x, feet.y, feet.z);
      drawnFeet.set(player.id, { x: g.position.x, y: g.position.y, z: g.position.z });
      tracker.current = null;
      if (!sameMotion(STILL, motion)) setMotion(STILL);
      return;
    }
    drawnFeet.set(player.id, { x: p.x, y: p.y, z: p.z });
    tracker.current = trackRemote(tracker.current, { x: p.x, y: p.y, z: p.z, moving: p.moving, groundY: ground.heightAt(p.x, p.z) }, delta);
    if (!sameMotion(tracker.current.motion, motion)) setMotion(tracker.current.motion);
  });

  return (
    <group ref={group} visible={false}>
      <Suspense fallback={null}>
        <HouseHead preset={PRESETS[player.colour]} name={player.name} {...motion} />
      </Suspense>
    </group>
  );
}
