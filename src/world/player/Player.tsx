import { Suspense, useEffect, useRef, useState, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import { trailing, useClientStore } from '../../app/clientStore';
import { heldStick, takeJump } from '../../app/gameInput';
import { movementEnabled } from '../../app/inputMode';
import type { MutablePose } from '../../net/interpolate';
import type { Colour } from '../../net/protocol';
import { useRoomView, type RoomClient } from '../../net/room';
import type { PlayerId } from '../../retro/types';
import { climbTarget, mountOf, riderOf, type Riders } from '../../toys/stack';
import type { Sea } from '../../retro/sea';
import { HouseHead, type HouseHeadHandle } from '../character/HouseHead';
import { sameMotion, STILL, type Motion } from '../character/locomotion';
import { PRESETS } from '../character/preset';
import type { Ground } from '../ground/ground';
import { frameSeconds } from '../motion/frameSeconds';
import { isBusy, riderFeet, stackHeads } from '../toys/bodies';
import type { Vec3 } from '../vec3';
import { useHands, useHolds, useReaction } from '../useRetroView';
import type { Whirlpool } from '../whirlpool';
import { LandingHold } from './landingHold';
import { isThrow } from './thrown';
import { carriedAt, dismount, fadeAlpha, hasDived, launch, step, type PlayerMode, type PlayerState } from './controller';

declare global {
  interface Window {
    __player?: { position: () => [number, number, number]; mode: () => PlayerMode['kind'] };
  }
}

const AXES: Readonly<Record<string, readonly [forward: number, right: number]>> = {
  KeyW: [1, 0],
  ArrowUp: [1, 0],
  KeyS: [-1, 0],
  ArrowDown: [-1, 0],
  KeyA: [0, -1],
  ArrowLeft: [0, -1],
  KeyD: [0, 1],
  ArrowRight: [0, 1],
};
const RUN_KEYS = ['ShiftLeft', 'ShiftRight'];
const SCROLL_KEYS = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

// Keys only count while the input mode lets the player move, and the set empties the
// moment it stops, so keys typed into a field never walk the player.
function useHeldKeys() {
  const held = useRef(new Set<string>());
  useEffect(() => {
    const keys = held.current;
    const enabled = () => movementEnabled(useClientStore.getState().input);
    const down = (e: KeyboardEvent) => {
      if (!enabled()) return;
      // By touch the buttons can hold the focus of a keyboard, whose Space presses them.
      if (e.code === 'Space' && useClientStore.getState().touch && e.target instanceof HTMLButtonElement) return;
      keys.add(e.code);
      if (SCROLL_KEYS.has(e.code)) e.preventDefault();
    };
    const up = (e: KeyboardEvent) => keys.delete(e.code);
    const clear = () => keys.clear();
    const unsubscribe = useClientStore.subscribe((s) => {
      if (!movementEnabled(s.input)) clear();
    });
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', clear);
    return () => {
      unsubscribe();
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', clear);
    };
  }, []);
  return held;
}

interface PlayerProps {
  ground: Ground;
  state: RefObject<PlayerState>;
  yaw: RefObject<number>;
  fade: RefObject<HTMLDivElement | null>;
  room: RoomClient;
  colour: Colour;
  name: string;
  oneTagOverlay: boolean;
  /** The retro's water rule for the current phase. */
  sea: Sea;
  whirlpool: Whirlpool;
  /** Called once, when the spin-down through the whirlpool ends. */
  onDive: () => void;
  /** Written every frame: the movement state the body animates from, for the first-person arms. */
  motionOut: RefObject<Motion>;
}

// The wire's ry turns a body whose local +z is its front, so it faces (sin ry, cos ry),
// while the shared yaw faces (-sin yaw, -cos yaw). atan2 also keeps a yaw that has
// wound up over many turns inside the protocol's coordinate bound.
const yawToRy = (yaw: number) => Math.atan2(-Math.sin(yaw), -Math.cos(yaw));

const NO_RIDERS: Riders = new Map();
/** One climb request per fall is plenty; a refused one is retried no sooner than this. */
const CLIMB_RETRY_MS = 400;

/**
 * T41. Carried: the feet follow the base as this client draws it; the controller is
 * suspended. Unmounted while still carried: fall. Never moves another player's body.
 */
function followStack(state: PlayerState, riders: Riders, you: PlayerId | null, feetOf: (p: PlayerId) => Vec3 | null): PlayerState {
  if (you !== null && riders.has(you)) {
    const feet = riderFeet(riders, you, feetOf);
    return feet ? carriedAt(feet) : state.mode.kind === 'carried' ? state : carriedAt(state.position);
  }
  return dismount(state);
}

export function Player({ ground, state, yaw, fade, room, colour, name, oneTagOverlay, sea, whirlpool, onDive, motionOut }: PlayerProps) {
  const body = useRef<Group>(null);
  const head = useRef<HouseHeadHandle>(null);
  const landing = useRef(new LandingHold()).current;
  const thrown = useRef(false);
  const [motion, setMotion] = useState<Motion>(STILL);
  const ry = useRef(yawToRy(yaw.current));
  const held = useHeldKeys();
  const firstPerson = useClientStore((s) => s.cameraMode === 'first');
  // Seen from the facilitator's side while following (T86), this player's own body has to be there.
  const inside = useClientStore((s) => s.cameraMode === 'first' && !trailing(s));
  const { you } = useRoomView(room);
  const holds = useHolds(room, you);
  const handUp = useHands(room).some((id) => id === you);
  const reaction = useReaction(room, you);
  const landedAt = useRef(-Infinity);
  const climbedAt = useRef(-Infinity);
  // The player this one last rode, until it lands: a thrown or wriggling body falls past that roof.
  const leftMount = useRef<PlayerId | null>(null);
  const sample = useRef<MutablePose>({ x: 0, y: 0, z: 0, ry: 0, moving: false });

  useEffect(() => {
    const apply = (v: Vec3) => {
      state.current = launch(state.current, v);
      thrown.current = isThrow(v);
    };
    const offLaunch = room.onLaunch(apply);
    return offLaunch;
  }, [room, state]);
  const seaNow = useRef(sea);
  seaNow.current = sea;
  const dived = useRef(false);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    window.__player = {
      position: () => {
        const { x, y, z } = state.current.position;
        return [x, y, z];
      },
      mode: () => state.current.mode.kind,
    };
    return () => {
      delete window.__player;
    };
  }, [state]);

  useFrame((root, delta) => {
    const keys = held.current;
    let forward = 0;
    let right = 0;
    for (const code of keys) {
      const axis = AXES[code];
      if (!axis) continue;
      forward += axis[0];
      right += axis[1];
    }
    // Only the stick's direction, so a thumb walks and runs at the keys' two speeds.
    const stick = heldStick();
    const push = Math.hypot(stick.x, stick.y) || 1;
    const input = {
      forward: Math.sign(forward) || -stick.y / push,
      right: Math.sign(right) || stick.x / push,
      run: stick.run || RUN_KEYS.some((k) => keys.has(k)),
      jump: takeJump() || keys.has('Space'),
      yaw: yaw.current,
    };
    const now = performance.now();
    const { you, retro, players } = room.getView();
    const riders = retro?.toys.get().riders ?? NO_RIDERS;
    const feetOf = (p: PlayerId): Vec3 | null => {
      if (p === you) return state.current.position;
      const s = sample.current;
      return room.sampleRemote(p, now, s) ? { x: s.x, y: s.y, z: s.z } : null;
    };
    state.current = followStack(state.current, riders, you, feetOf);
    const from = state.current.position;
    const was = state.current.mode.kind;
    state.current = step(state.current, input, ground, delta, seaNow.current, whirlpool);
    const mode = state.current.mode;
    const landed = was === 'flung' && mode.kind === 'grounded';
    if (landed) landedAt.current = now;
    room.setBusy(isBusy(useClientStore.getState().input, mode.kind, now - landedAt.current));
    useClientStore.getState().setCarry(mode.kind === 'carried' ? 'carried' : you && riderOf(riders, you) ? 'carrying' : null);
    if (you) leftMount.current = mountOf(riders, you) ?? (mode.kind === 'airborne' || mode.kind === 'flung' ? leftMount.current : null);
    // A slow frame can go from the air to the ground in one step, so the mode before it counts too.
    const falling = (k: PlayerMode['kind']) => k === 'airborne' || k === 'flung';
    const climbing = retro?.toys.get().extras?.throwPlayers === true;
    if (you && retro && climbing && (falling(was) || falling(mode.kind)) && now - climbedAt.current > CLIMB_RETRY_MS) {
      const others = [...players.keys()].filter((p) => p !== you);
      const onto = climbTarget(from, state.current.position, stackHeads(riders, others, you, leftMount.current, feetOf));
      if (onto) {
        climbedAt.current = now;
        void retro.climb(onto);
      }
    }
    if (state.current.mode.kind === 'diving') yaw.current += delta * 6 * (state.current.mode.t + 0.3);
    if (hasDived(state.current.mode) && !dived.current) {
      dived.current = true;
      onDive();
    }
    const { x, y, z } = state.current.position;
    const moving = x !== from.x || y !== from.y || z !== from.z;
    const walking = x !== from.x || z !== from.z;
    // First person faces where the player looks; the orbit body faces the way it last walked.
    if (firstPerson) ry.current = yawToRy(yaw.current);
    else if (walking) ry.current = Math.atan2(x - from.x, z - from.z);
    if (landed && thrown.current) landing.land(ground, state.current.position, ry.current);
    if (body.current) {
      body.current.position.set(x, y, z);
      body.current.rotation.set(0, ry.current, 0);
      if (mode.kind === 'grounded' || mode.kind === 'airborne') landing.draw(body.current, head.current, frameSeconds(root, delta));
      else landing.stop(head.current);
    }
    const flying = mode.kind === 'airborne' || mode.kind === 'flung';
    const next = { moving: walking && mode.kind !== 'carried', running: walking && input.run, airborne: flying };
    motionOut.current = next;
    if (!sameMotion(next, motion)) setMotion(next);
    room.sendPose({ x, y, z, ry: ry.current, moving }, now);
    if (fade.current) fade.current.style.opacity = String(fadeAlpha(state.current.mode));
  });

  return (
    <group ref={body} visible={!inside}>
      <Suspense fallback={null}>
        <HouseHead ref={head} preset={PRESETS[colour]} name={name} tag={false} hand={handUp && !inside} reaction={inside ? null : reaction} oneTagOverlay={oneTagOverlay} playerId={you ?? undefined} holds={holds} hidden={inside} {...motion} />
      </Suspense>
    </group>
  );
}
