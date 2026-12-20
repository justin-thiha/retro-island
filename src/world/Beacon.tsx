import type { PlayerView } from '../retro/project';
import type { Ground } from './ground/ground';
import { noInk } from './look/InkHull';
import { beacon } from './stations/layout';

const HEIGHT = 140;

/**
 * A tall beam at the current stop. Fog never hides it and it never hides what stands
 * behind it. Front faces only, so a player standing inside it sees no haze.
 */
export function Beacon({ view, ground }: { view: PlayerView; ground: Ground }) {
  const { x, z } = beacon(view);
  return (
    <mesh name="beacon" position={[x, ground.heightAt(x, z) + HEIGHT / 2, z]} renderOrder={1} onUpdate={noInk}>
      <cylinderGeometry args={[2.2, 2.2, HEIGHT, 20, 1, true]} />
      <meshBasicMaterial color="#FFD84D" transparent opacity={0.55} depthWrite={false} fog={false} />
    </mesh>
  );
}
