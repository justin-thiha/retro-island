import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { BufferAttribute, BufferGeometry, Color, type Mesh } from 'three';
import look from '../../art/island/look.json';
import { noInk } from './look/InkHull';
import { PALETTE, type PaletteRole } from './look/palette';
import { toonMaterial } from './look/toon';
import { WHIRLPOOL } from './whirlpool';

const W = look.whirlpool;
const RINGS = 6;
const SPOKES = 16;

/**
 * A low-poly funnel: rings narrowing and sinking toward the throat, each turned a little
 * further than the one above, striped in foam along the spiral and darkening with depth.
 */
function vortexGeometry(): BufferGeometry {
  const ring = (i: number) => {
    const f = i / RINGS;
    // The lip overlaps the hole in the sea so no gap shows between them.
    return { r: (W.radius + 0.4) * (1 - f) ** 0.8 + 0.25, y: 0.03 - W.depth * f ** 1.4, twist: f * W.twist };
  };
  const positions: number[] = [];
  const colours: number[] = [];
  const foam = new Color(PALETTE[W.foam as PaletteRole]);
  const water = new Color(PALETTE[W.water as PaletteRole]);
  const throat = new Color(PALETTE[W.throat as PaletteRole]);
  const c = new Color();
  const at = (i: number, k: number) => {
    const { r, y, twist } = ring(i);
    const a = (k / SPOKES) * Math.PI * 2 + twist;
    return [Math.cos(a) * r, y, Math.sin(a) * r] as const;
  };
  const tri = (p: readonly (readonly [number, number, number])[], colour: Color) => {
    for (const v of p) {
      positions.push(...v);
      colours.push(colour.r, colour.g, colour.b);
    }
  };
  for (let i = 0; i < RINGS; i++) {
    const deep = i / (RINGS - 1);
    for (let k = 0; k < SPOKES; k++) {
      const striped = (k + i) % 4 === 0;
      c.copy(water).lerp(throat, deep * 0.85);
      if (striped) c.lerp(foam, 0.75 * (1 - deep * 0.6));
      // Wound so the faces look up out of the funnel.
      tri([at(i, k), at(i + 1, k), at(i, k + 1)], c);
      tri([at(i, k + 1), at(i + 1, k), at(i + 1, k + 1)], c);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(colours), 3));
  g.computeVertexNormals();
  return g;
}

/** The whirlpool beside the summit, always drawn and always turning; water is never inked. */
export function WhirlpoolVortex() {
  const geometry = useMemo(vortexGeometry, []);
  const mesh = useRef<Mesh>(null);
  useFrame((_, dt) => {
    if (mesh.current) mesh.current.rotation.y -= dt * W.spin;
  });
  return (
    <mesh
      ref={mesh}
      name="whirlpool"
      position={[WHIRLPOOL.x, 0, WHIRLPOOL.z]}
      geometry={geometry}
      material={toonMaterial('white', { vertexColors: true })}
      onUpdate={noInk}
    />
  );
}
