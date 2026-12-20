import { useEffect, useRef, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { PerspectiveCamera } from 'three';
import { useClientStore, type CameraMode } from '../../app/clientStore';
import { movementEnabled } from '../../app/inputMode';
import type { Ground } from '../ground/ground';
import { MAX_DT, type PlayerState } from '../player/controller';
import { eyeOf, lookBy, type Look } from './firstPerson';
import { DEFAULT_DISTANCE, DEFAULT_PITCH, dragOrbit, startRig, stepRig, zoomOrbit, type Orbit, type Rig } from './rig';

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
}

// Both rigs read the shared yaw and the player's feet. First person owns the yaw while
// it is active; the orbit rig owns it otherwise, and restarts from it on every switch.
export function CameraRig({ ground, player, yaw }: CameraRigProps) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const canvas = useThree((s) => s.gl.domElement);
  const mode = useClientStore((s) => s.cameraMode);
  // Each view has its own field of view: first person wants width, the orbit framing wants the character.
  const fov = useClientStore((s) => (s.cameraMode === 'first' ? s.settings.fov : s.settings.orbitFov));
  const rig = useRef<Rig>(startRig({ yaw: yaw.current, pitch: DEFAULT_PITCH, distance: DEFAULT_DISTANCE }, player.current.position, ground));
  const pitch = useRef(0);
  const lastMode = useRef<CameraMode>(mode);

  useEffect(() => {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }, [camera, fov]);

  useEffect(() => {
    const store = useClientStore;
    const move = (e: MouseEvent) => {
      const { input, cameraMode, settings } = store.getState();
      if (!movementEnabled(input)) return;
      const s = settings.sensitivity;
      if (cameraMode === 'first') {
        const look = lookBy({ yaw: yaw.current, pitch: pitch.current }, e.movementX, e.movementY, s);
        yaw.current = look.yaw;
        pitch.current = look.pitch;
      } else {
        rig.current = { ...rig.current, orbit: dragOrbit(rig.current.orbit, e.movementX * s, e.movementY * s) };
      }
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
    document.addEventListener('mousemove', move);
    window.addEventListener('keydown', key);
    canvas.addEventListener('wheel', wheel, { passive: false });
    return () => {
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
    const feet = player.current.position;
    if (mode === 'first') {
      const eye = eyeOf(feet);
      camera.position.set(eye.x, eye.y, eye.z);
      camera.rotation.set(pitch.current, yaw.current, 0, 'YXZ');
    } else {
      if (lastMode.current !== 'orbit') rig.current = startRig({ ...rig.current.orbit, yaw: yaw.current }, feet, ground);
      const next = stepRig(rig.current, feet, ground, Math.min(delta, MAX_DT));
      rig.current = next.rig;
      yaw.current = next.rig.orbit.yaw;
      const { target } = next.rig;
      camera.position.set(next.camera.x, next.camera.y, next.camera.z);
      camera.lookAt(target.x, target.y, target.z);
    }
    lastMode.current = mode;
  });

  return null;
}
