import { useEffect, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { useClientStore } from '../app/clientStore';
import type { PlayerState } from './player/controller';
import { nearWhirlpool, WHIRLPOOL, type Whirlpool } from './whirlpool';

declare global {
  interface Window {
    __whirlpool?: () => Whirlpool;
  }
}

/** Publishes whether the player is near the whirlpool, for the DOM prompt beside it. */
export function WhirlpoolTracker({ player }: { player: RefObject<PlayerState> }) {
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    window.__whirlpool = () => WHIRLPOOL;
    return () => {
      delete window.__whirlpool;
    };
  }, []);

  useFrame(() => {
    useClientStore.getState().setNearWhirlpool(nearWhirlpool(WHIRLPOOL, player.current.position));
  });

  return null;
}
