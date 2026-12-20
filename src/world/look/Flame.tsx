import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group, Mesh } from 'three';
import { noInk } from './InkHull';
import { toonMaterial } from './toon';

/** The lab's flame: an outer flame cone round an ember core, flickering. Never outlined. */
export function Flame({ size, position = [0, 0, 0] }: { size: number; position?: [number, number, number] }) {
  const outer = useRef<Mesh>(null);
  const inner = useRef<Mesh>(null);
  const group = useRef<Group>(null);
  const seed = useRef(Math.random() * 10).current;
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const k = 1 + Math.sin(t * 9 + seed) * 0.08 + Math.sin(t * 13.7 + seed) * 0.05;
    if (outer.current) outer.current.scale.y = k;
    if (inner.current) inner.current.scale.y = 2 - k;
    if (group.current) group.current.rotation.y = t * 0.8;
  });
  return (
    <group ref={group} position={position} scale={size}>
      <mesh ref={outer} material={toonMaterial('flame', { emissive: 1 })} onUpdate={noInk} position={[0, 0.7, 0]}>
        <coneGeometry args={[0.55, 1.4, 7]} />
      </mesh>
      <mesh ref={inner} material={toonMaterial('ember', { emissive: 0.9 })} onUpdate={noInk} position={[0, 0.45, 0]}>
        <coneGeometry args={[0.32, 0.85, 7]} />
      </mesh>
    </group>
  );
}
