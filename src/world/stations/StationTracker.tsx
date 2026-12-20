import { useEffect, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { useClientStore } from '../../app/clientStore';
import type { PlayerState } from '../player/controller';
import { SPOTS, stationAt } from './station';

declare global {
  interface Window {
    __stations?: () => { id: string; phase: string | null; x: number; z: number; radius: number }[];
  }
}

/** Publishes the station the player stands in, for the DOM prompt and the interact key. */
export function StationTracker({ player }: { player: RefObject<PlayerState> }) {
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    window.__stations = () => SPOTS.map((s) => ({ id: s.id, phase: s.phase, x: s.position.x, z: s.position.z, radius: s.radius }));
    return () => {
      delete window.__stations;
    };
  }, []);

  useFrame(() => {
    useClientStore.getState().setStation(stationAt(player.current.position, SPOTS)?.id ?? null);
  });

  return null;
}
