import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { Mesh, MeshBasicMaterial } from 'three';
import { useClientStore } from '../app/clientStore';
import { fxTier, reducedMotion } from '../app/motion';
import type { PlayerView } from '../retro/project';
import type { Ground } from './ground/ground';
import { noInk } from './look/InkHull';
import { motionTime } from './motion/clock';
import { beacon } from './stations/layout';

const HEIGHT = 140;
const OPACITY = 0.55;
/** One swell of the beam as the room moves to its stop: wider by WIDEN, and nearly solid. */
const PULSE_S = 1;
const WIDEN = 0.7;
const BRIGHTEN = 0.35;

/**
 * A tall beam at the current stop. Fog never hides it and it never hides what stands
 * behind it. Front faces only, so a player standing inside it sees no haze. A phase change
 * shown by the banner makes it swell once (T95), except on Low and under reduced motion.
 */
export function Beacon({ view, ground }: { view: PlayerView; ground: Ground }) {
  const { x, z } = beacon(view);
  const beam = useRef<Mesh>(null);
  const pulsedAt = useRef(-Infinity);
  const get = useThree((s) => s.get);

  useEffect(
    () =>
      useClientStore.subscribe((now, was) => {
        if (now.phaseBanner === was.phaseBanner || !now.phaseBanner?.shown || get().frameloop === 'never') return;
        if (fxTier(now) !== 'low' && !reducedMotion()) pulsedAt.current = motionTime();
      }),
    [get],
  );

  useFrame(() => {
    if (!beam.current) return;
    const k = (motionTime() - pulsedAt.current) / PULSE_S;
    const swell = k < 1 ? Math.sin(Math.PI * k) ** 2 : 0;
    beam.current.scale.set(1 + WIDEN * swell, 1, 1 + WIDEN * swell);
    (beam.current.material as MeshBasicMaterial).opacity = OPACITY + BRIGHTEN * swell;
  });

  return (
    <mesh ref={beam} name="beacon" position={[x, ground.heightAt(x, z) + HEIGHT / 2, z]} renderOrder={1} onUpdate={noInk}>
      <cylinderGeometry args={[2.2, 2.2, HEIGHT, 20, 1, true]} />
      <meshBasicMaterial color="#FFD84D" transparent opacity={OPACITY} depthWrite={false} fog={false} />
    </mesh>
  );
}
