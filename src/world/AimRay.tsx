import { useEffect, useRef, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useClientStore } from '../app/clientStore';
import { castAim, createAimRaycaster } from './aim';
import type { Aim } from './aimTarget';
import { eyeOf } from './camera/firstPerson';
import type { PlayerState } from './player/controller';

declare global {
  interface Window {
    __aim?: () => Aim | null;
  }
}

// Mounted after the camera rig so the ray uses this frame's camera.
export function AimRay({ player }: { player: RefObject<PlayerState> }) {
  const raycaster = useRef(createAimRaycaster()).current;
  const camera = useThree((s) => s.camera);
  const scene = useThree((s) => s.scene);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    window.__aim = () => useClientStore.getState().aim;
    return () => {
      delete window.__aim;
    };
  }, []);

  useFrame(() => {
    // The camera is at the facilitator, or on its way back, so its sights are not this player's (T86).
    if (useClientStore.getState().cameraAway) return useClientStore.getState().setAim(null);
    useClientStore.getState().setAim(castAim(raycaster, camera, scene, eyeOf(player.current.position)));
  });

  return null;
}
