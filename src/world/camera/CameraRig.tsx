import { useEffect, useRef, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Quaternion, Vector3, type PerspectiveCamera } from 'three';
import { trailing, useClientStore, type CameraMode } from '../../app/clientStore';
import { onAct } from '../../app/gameInput';
import { movementEnabled } from '../../app/inputMode';
import { reducedMotion } from '../../app/motion';
import type { MutablePose } from '../../net/interpolate';
import type { RoomClient } from '../../net/room';
import type { Ground } from '../ground/ground';
import { MAX_DT, type PlayerState } from '../player/controller';
import { eyeOf, lookBy, type Look } from './firstPerson';
import { behind, followOrbit, GLIDE_SECONDS, jumped } from './follow';
import { DEFAULT_DISTANCE, DEFAULT_PITCH, dragOrbit, liftClear, scaleOrbit, startRig, stepRig, TERRAIN_MARGIN, zoomOrbit, type Orbit, type Rig } from './rig';

declare global {
  interface Window {
    __camera?: {
      position: () => [number, number, number];
      target: () => [number, number, number];
      orbit: () => Orbit;
      mode: () => CameraMode;
      look: () => Look;
      fov: () => number;
    };
  }
}

interface CameraRigProps {
  ground: Ground;
  player: RefObject<PlayerState>;
  yaw: RefObject<number>;
  room: RoomClient;
  /** Counts the gathers this body has jumped for. */
  jumps: RefObject<number>;
}

/** How long after this body's own jump the facilitator's can still arrive, in seconds. */
const GATHERED_WITHIN = 1.5;

/** The camera's way from where it was to a view that has just changed place. */
interface Glide {
  readonly from: Vector3;
  readonly turn: Quaternion;
  t: number;
}

const scratch = { position: new Vector3(), turn: new Quaternion() };

// Both rigs read the shared yaw and the player's feet. First person owns the yaw while
// it is active; the orbit rig owns it otherwise, and restarts from it on every switch.
// While following (T86) a rig on the facilitator's head draws instead, and the player's
// own yaw, pitch and body are left alone.
export function CameraRig({ ground, player, yaw, room, jumps }: CameraRigProps) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const canvas = useThree((s) => s.gl.domElement);
  const mode = useClientStore((s) => s.cameraMode);
  // Each view has its own field of view: first person wants width, the orbit framing wants the character.
  const fov = useClientStore((s) => (s.cameraMode === 'first' ? s.settings.fov : s.settings.orbitFov));
  const rig = useRef<Rig>(startRig({ yaw: yaw.current, pitch: DEFAULT_PITCH, distance: DEFAULT_DISTANCE }, player.current.position, ground));
  const pitch = useRef(0);
  const lastMode = useRef<CameraMode>(mode);
  // First person has no orbit of its own to follow with. The orbit view follows with `rig`.
  const chase = useRef(rig.current);
  const fac = useRef<MutablePose>({ x: 0, y: 0, z: 0, ry: 0, moving: false });
  const wasFollowing = useRef(false);
  const glide = useRef<Glide | null>(null);
  const jumpsSeen = useRef(jumps.current);
  const sinceJump = useRef(Infinity);

  useEffect(() => {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }, [camera, fov]);

  useEffect(() => {
    const store = useClientStore;
    const turn = (dx: number, dy: number) => {
      const { input, cameraMode, settings } = store.getState();
      if (!movementEnabled(input)) return;
      const s = settings.sensitivity;
      if (cameraMode === 'first') {
        // The view is the facilitator's; turning unseen would also turn this player's body.
        if (trailing(store.getState())) return;
        const look = lookBy({ yaw: yaw.current, pitch: pitch.current }, dx, dy, s);
        yaw.current = look.yaw;
        pitch.current = look.pitch;
      } else {
        rig.current = { ...rig.current, orbit: dragOrbit(rig.current.orbit, dx * s, dy * s) };
      }
    };
    // By touch the player moves with no lock, and a trackpad's cursor on its way to a button is not a look.
    const move = (e: MouseEvent) => {
      const { input } = store.getState();
      if (input.mode === 'explore' && input.locked) turn(e.movementX, e.movementY);
    };
    const key = (e: KeyboardEvent) => {
      if (e.code !== 'KeyV' || e.repeat || !movementEnabled(store.getState().input)) return;
      store.getState().toggleCamera();
    };
    const wheel = (e: WheelEvent) => {
      if (store.getState().cameraMode !== 'orbit') return;
      e.preventDefault();
      rig.current = { ...rig.current, orbit: zoomOrbit(rig.current.orbit, e.deltaY) };
    };
    const offAct = onAct((a) => {
      if (a.type === 'look') turn(a.dx, a.dy);
      if (a.type === 'zoom') rig.current = { ...rig.current, orbit: scaleOrbit(rig.current.orbit, a.ratio) };
    });
    document.addEventListener('mousemove', move);
    window.addEventListener('keydown', key);
    canvas.addEventListener('wheel', wheel, { passive: false });
    return () => {
      offAct();
      document.removeEventListener('mousemove', move);
      window.removeEventListener('keydown', key);
      canvas.removeEventListener('wheel', wheel);
    };
  }, [canvas, yaw]);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    window.__camera = {
      position: () => camera.position.toArray(),
      target: () => {
        const { x, y, z } =
          useClientStore.getState().cameraMode === 'first' ? eyeOf(player.current.position) : rig.current.target;
        return [x, y, z];
      },
      orbit: () => rig.current.orbit,
      mode: () => useClientStore.getState().cameraMode,
      look: () => ({ yaw: yaw.current, pitch: pitch.current }),
      fov: () => camera.fov,
    };
    return () => {
      delete window.__camera;
    };
  }, [camera, player, yaw]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, MAX_DT);
    const leader = useClientStore.getState().following ? room.getView().retro?.view().facilitator : null;
    const following = leader != null && room.sampleRemote(leader, performance.now(), fac.current);
    sinceJump.current += dt;
    if (jumps.current !== jumpsSeen.current) {
      jumpsSeen.current = jumps.current;
      sinceJump.current = 0;
      // The iris opens on the new place, so the camera is already there.
      if (!following) {
        rig.current = startRig({ ...rig.current.orbit, yaw: yaw.current }, player.current.position, ground);
        glide.current = null;
      }
    }
    const active = mode === 'first' && following ? chase : rig;
    const feet = following ? fac.current : player.current.position;
    const leaderJumped = following && jumped(active.current, feet);
    const restart = following !== wasFollowing.current || (following && mode !== lastMode.current) || leaderJumped;
    if (restart) {
      active.current = startRig(active === chase ? behind(fac.current.ry) : { ...rig.current.orbit, yaw: yaw.current }, feet, ground);
      // A gather moves them both, so a follower's view cuts to the new place as their own does.
      const gathered = leaderJumped && sinceJump.current < GATHERED_WITHIN;
      glide.current = reducedMotion() || gathered ? null : { from: camera.position.clone(), turn: camera.quaternion.clone(), t: 0 };
    }
    wasFollowing.current = following;

    if (mode === 'first' && !following) {
      const eye = eyeOf(feet);
      camera.position.set(eye.x, eye.y, eye.z);
      camera.rotation.set(pitch.current, yaw.current, 0, 'YXZ');
    } else {
      if (mode === 'orbit' && lastMode.current !== 'orbit') rig.current = startRig({ ...rig.current.orbit, yaw: yaw.current }, feet, ground);
      if (following) active.current = { ...active.current, orbit: followOrbit(active.current.orbit, fac.current.ry, mode, dt) };
      const next = stepRig(active.current, feet, ground, dt);
      active.current = next.rig;
      if (active === rig) yaw.current = next.rig.orbit.yaw;
      const { target } = next.rig;
      camera.position.set(next.camera.x, next.camera.y, next.camera.z);
      camera.lookAt(target.x, target.y, target.z);
    }
    lastMode.current = mode;

    const g = glide.current;
    useClientStore.getState().setCameraAway(following || g !== null);
    if (!g) {
      // A facilitator moved across the island arrives over a few frames, in a straight line through the hill.
      if (following && camera.position.y < ground.heightAt(camera.position.x, camera.position.z) + TERRAIN_MARGIN) {
        camera.position.y = liftClear(ground, camera.position).y;
      }
      return;
    }
    g.t = Math.min(1, g.t + dt / GLIDE_SECONDS);
    const s = g.t * g.t * (3 - 2 * g.t);
    const at = liftClear(ground, scratch.position.lerpVectors(g.from, camera.position, s));
    camera.position.set(at.x, at.y, at.z);
    camera.quaternion.copy(scratch.turn.slerpQuaternions(g.turn, camera.quaternion, s));
    if (g.t === 1) glide.current = null;
  });

  return null;
}
