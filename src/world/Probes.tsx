import { useEffect, useRef } from 'react';
import type { Mesh } from 'three';
import { markInteractable } from './aim';
import { PROBE_SIZE, type Probe } from './probeFixture';

function ProbeBox({ probe }: { probe: Probe }) {
  const mesh = useRef<Mesh>(null);
  useEffect(() => {
    if (mesh.current) markInteractable(mesh.current, { kind: 'probe', id: probe.id });
  }, [probe.id]);
  const { x, y, z } = probe.position;
  return (
    <mesh ref={mesh} position={[x, y, z]} rotation={[0, probe.yaw, 0]}>
      <boxGeometry args={[PROBE_SIZE.width, PROBE_SIZE.height, PROBE_SIZE.depth]} />
      <meshStandardMaterial color="#6b8fd6" />
    </mesh>
  );
}

export function Probes({ probes }: { probes: readonly Probe[] }) {
  return probes.map((p) => <ProbeBox key={p.id} probe={p} />);
}
