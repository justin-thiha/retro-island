import { Suspense, useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import type { MutablePose } from '../net/interpolate';
import type { Player } from '../net/protocol';
import { useRoomView, type RoomClient } from '../net/room';
import { TagFollowButton } from '../app/FollowButton';
import { useFacilitator, useHands, useHolds, useReaction } from './useRetroView';
import { HouseHead, type HouseHeadHandle } from './character/HouseHead';
import { sameMotion, STILL, trackRemote, type Motion, type RemoteTracker } from './character/locomotion';
import { PRESETS } from './character/preset';
import type { Ground } from './ground/ground';
import { frameSeconds } from './motion/frameSeconds';
import type { PlayerId } from '../retro/types';
import { LandingHold } from './player/landingHold';
import { RemoteThrow } from './player/thrown';
import { riderFeet } from './toys/bodies';
import type { Vec3 } from './vec3';

/** Every remote body's feet as drawn this frame, riders on their stacks; read by the T41 dev hook and the grab aim. */
export const drawnFeet = new Map<PlayerId, { x: number; y: number; z: number }>();

/**
 * T41: a rider is drawn on its base as this client draws the base, so the stack stays rigid.
 * Null when the player rides nobody. Scratch is overwritten.
 */
export function ridingFeet(room: RoomClient, player: PlayerId, now: number, scratch: MutablePose): Vec3 | null {
  const { you, retro } = room.getView();
  const riders = retro?.toys.get().riders;
  if (!riders?.has(player)) return null;
  return riderFeet(riders, player, (id) => {
    if (id === you) return room.localPose();
    return room.sampleRemote(id, now, scratch) ? scratch : null;
  });
}

// One element, so a body that re-renders keeps its tag as it was.
const FOLLOW = <TagFollowButton />;

/** One house-head per roster entry except you. Re-renders only when the roster changes or a hand goes up or down. */
export function RemotePlayers({ room, ground, oneTagOverlay }: { room: RoomClient; ground: Ground; oneTagOverlay: boolean }) {
  const { you, players } = useRoomView(room);
  const hands = useHands(room);
  const facilitator = useFacilitator(room);
  return [...players.values()]
    .filter((p) => p.id !== you)
    .map((p) => <RemotePlayer key={p.id} room={room} ground={ground} player={p} hand={hands.includes(p.id)} leads={p.id === facilitator} oneTagOverlay={oneTagOverlay} />);
}

function RemotePlayer({ room, ground, player, hand, leads, oneTagOverlay }: { room: RoomClient; ground: Ground; player: Player; hand: boolean; leads: boolean; oneTagOverlay: boolean }) {
  const group = useRef<Group>(null);
  const pose = useRef<MutablePose>({ x: 0, y: 0, z: 0, ry: 0, moving: false });
  const base = useRef<MutablePose>({ x: 0, y: 0, z: 0, ry: 0, moving: false });
  const tracker = useRef<RemoteTracker | null>(null);
  const [motion, setMotion] = useState<Motion>(STILL);
  const holds = useHolds(room, player.id);
  const reaction = useReaction(room, player.id);
  const head = useRef<HouseHeadHandle>(null);
  const landing = useRef(new LandingHold()).current;
  const thrown = useRef(new RemoteThrow()).current;
  useEffect(() => {
    const offLaunch = room.onRemoteLaunch((id, v) => {
      const from = drawnFeet.get(id);
      if (id === player.id && from) thrown.launched(from, v, ground, performance.now());
    });
    // A gather moves everyone, thrown or not.
    const offTeleport = room.onTeleport(() => thrown.cancel());
    return () => {
      offLaunch();
      offTeleport();
    };
  }, [room, ground, player.id, thrown]);
  useEffect(() => () => void drawnFeet.delete(player.id), [player.id]);

  useFrame((state, delta) => {
    const g = group.current;
    if (!g) return;
    const p = pose.current;
    const now = performance.now();
    g.visible = room.sampleRemote(player.id, now, p);
    g.position.set(p.x, p.y, p.z);
    g.rotation.y = p.ry;
    if (!g.visible) {
      drawnFeet.delete(player.id);
      thrown.cancel();
      return;
    }
    if (room.getView().retro?.toys.get().riders.has(player.id)) {
      thrown.cancel();
      landing.stop(head.current);
      const feet = ridingFeet(room, player.id, now, base.current);
      if (feet) g.position.set(feet.x, feet.y, feet.z);
      drawnFeet.set(player.id, { x: g.position.x, y: g.position.y, z: g.position.z });
      tracker.current = null;
      if (!sameMotion(STILL, motion)) setMotion(STILL);
      return;
    }
    const groundY = ground.heightAt(p.x, p.z);
    if (thrown.lands(p, ground, now)) landing.land(ground, { x: p.x, y: groundY, z: p.z }, p.ry);
    landing.draw(g, head.current, frameSeconds(state, delta));
    drawnFeet.set(player.id, { x: g.position.x, y: g.position.y, z: g.position.z });
    tracker.current = trackRemote(tracker.current, { x: p.x, y: p.y, z: p.z, moving: p.moving, groundY }, delta);
    if (!sameMotion(tracker.current.motion, motion)) setMotion(tracker.current.motion);
  });

  return (
    <group ref={group} visible={false}>
      <Suspense fallback={null}>
        <HouseHead ref={head} preset={PRESETS[player.colour]} name={player.name} hand={hand} reaction={reaction} leads={leads} tagAction={leads ? FOLLOW : null} oneTagOverlay={oneTagOverlay} playerId={player.id} holds={holds} {...motion} />
      </Suspense>
    </group>
  );
}
