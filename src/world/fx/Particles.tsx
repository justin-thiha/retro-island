import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { AdditiveBlending, CircleGeometry, DoubleSide, IcosahedronGeometry, MeshBasicMaterial, PlaneGeometry, RingGeometry, ShaderMaterial, Shape, ShapeGeometry } from 'three';
import fx from '../../../art/motion/fx.json';
import { useClientStore } from '../../app/clientStore';
import { toonMaterial } from '../look/toon';
import { frameSeconds } from '../motion/frameSeconds';
import { createPool } from './pool';

const { impactPebble, impactPlayer, campfireSparks, confetti, fireworks } = fx.effects;
const { dust, chips: grit } = impactPebble.layers;

// The most puffs at once is the pebble drop when voting closes: on each tower a pebble lands every gapMs, and
// several landings' dust is still up. Eight towers of it also cover a full room's spawnPoof at the same moment.
const TOWERS = 8;
const atOnce = ({ count, lifeMs, lifeVar }: typeof dust) => TOWERS * count * Math.ceil((lifeMs * (1 + lifeVar)) / fx.tallyCover.pebbles.gapMs);
/** Thrown players, balls, flags and posts coming down together. Past it the extra ones go without. */
const LANDINGS = 16;

/** Opaque and inked. */
export const puffs = createPool({ max: atOnce(dust), geometry: new IcosahedronGeometry(1, 3), material: toonMaterial('white', { kind: 'tinted' }), layer: 'ink', turn: 'tumble', clears: true });
export const chips = createPool({ max: atOnce(grit), geometry: new IcosahedronGeometry(1, 0), material: toonMaterial('white', { kind: 'tinted' }), layer: 'ink', turn: 'tumble' });

/** Flame and spark cores. */
export const glows = createPool({
  max: campfireSparks.layers.cores.count,
  geometry: new CircleGeometry(1, 20),
  // Fog would add the sky's colour to it. three draws a translucent mesh with two sides twice unless told not to.
  material: new MeshBasicMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, forceSinglePass: true, fog: false }),
  layer: 'noInk',
  turn: 'face',
});

/**
 * Unlit and one colour each, as the lab's flat shapes. A `shaded` one darkens when seen near its edge, so a flake
 * flickers as it turns. A `fading` one takes its opacity from its pool.
 */
function flat({ shaded = false, fading = false } = {}): ShaderMaterial {
  return new ShaderMaterial({
    side: DoubleSide,
    transparent: fading,
    depthWrite: !fading,
    forceSinglePass: true,
    defines: { ...(shaded && { SHADED: '' }), ...(fading && { FADING: '' }) },
    vertexShader: /* glsl */ `
      varying vec3 vColour;
      varying float vAlpha;
      varying vec3 vFacing;
      #ifdef FADING
        attribute float instanceAlpha;
      #endif
      void main() {
        vColour = vec3(1.0);
        #ifdef USE_INSTANCING_COLOR
          vColour = instanceColor;
        #endif
        vAlpha = 1.0;
        #ifdef FADING
          vAlpha = instanceAlpha;
        #endif
        vFacing = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vColour;
      varying float vAlpha;
      varying vec3 vFacing;
      void main() {
        float light = 1.0;
        #ifdef SHADED
          if (abs(vFacing.z) < 0.62) light = 0.62;
        #endif
        gl_FragColor = vec4(vColour * light, vAlpha);
        #include <colorspace_fragment>
      }`,
  });
}

/** A long diamond, its blunt end leading along +x. */
const spark = () => new ShapeGeometry(new Shape().moveTo(-1, 0).lineTo(0.35, 0.5).lineTo(1, 0).lineTo(0.35, -0.5));

function star(): ShapeGeometry {
  const s = new Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 + Math.PI / 2;
    const r = i % 2 ? 0.45 : 1;
    s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  return new ShapeGeometry(s);
}

/** Sparks, rockets and firework bursts, each stretched along its flight. */
export const sparks = createPool({
  // The finish, the campfire and the landings can hardly meet, but none should thin another.
  max: fireworks.layers.bursts.count + fireworks.shells.count + campfireSparks.layers.sparks.count + LANDINGS * impactPlayer.layers.sparks.count,
  geometry: spark(),
  material: flat(),
  layer: 'noInk',
  turn: 'streak',
});

/** Confetti, with room for a second reveal while the first is still falling. */
export const flakes = createPool({ max: 2 * confetti.layers.flakes.count, geometry: new PlaneGeometry(1.5, 1), material: flat({ shaded: true }), layer: 'noInk', turn: 'flutter' });

/**
 * The light at the heart of a firework as it bursts. At most two start in any second, for players sensitive to
 * flashing: the first and third are only 20 ms further apart than that, and slow frames can bring them closer.
 */
export const flashes = createPool({
  max: fireworks.layers.flash.count,
  geometry: new CircleGeometry(1, 20),
  material: flat({ fading: true }),
  layer: 'noInk',
  turn: 'face',
  fades: true,
  startsASecond: 2,
});

export const stars = createPool({ max: LANDINGS * impactPlayer.layers.stars.count, geometry: star(), material: flat(), layer: 'noInk', turn: 'twinkle' });

/** Each grows flat on the ground something landed on. */
export const rings = createPool({ max: LANDINGS, geometry: new RingGeometry(0.84, 1, 48).rotateX(-Math.PI / 2), material: flat({ fading: true }), layer: 'noInk', turn: 'lie', fades: true });

const POOLS = { puffs, chips, glows, sparks, flakes, flashes, stars, rings };
const DRAWN_LAST: Partial<Record<keyof typeof POOLS, number>> = { flashes: 2, rings: 2, glows: 3 };

declare global {
  interface Window {
    /** Dev only, while the island is up. */
    __fx?: typeof POOLS;
  }
}

/** Mounted from the start, so ShaderWarmup links every material before anything plays. */
export function Particles() {
  // three asks a linked program for its log at its first draw, which waits on every frame the GPU still holds. So
  // each pool is drawn once at load with nothing in it, and again when the recipe changes.
  const recipe = useClientStore((s) => s.recipe);
  const primedFor = useRef<typeof recipe>(null);
  useFrame((state, delta) => {
    const priming = primedFor.current !== recipe;
    primedFor.current = recipe;
    for (const pool of Object.values(POOLS)) {
      pool.step(frameSeconds(state, delta), state.camera.quaternion);
      if (priming) pool.prime();
    }
  });

  useEffect(() => {
    if (import.meta.env.DEV) window.__fx = POOLS;
    return () => {
      delete window.__fx;
      for (const pool of Object.values(POOLS)) pool.clear();
    };
  }, []);

  return (
    <>
      {(Object.keys(POOLS) as (keyof typeof POOLS)[]).map((name) => (
        <primitive key={name} object={POOLS[name].mesh} name={`fx-${name}`} renderOrder={DRAWN_LAST[name] ?? 0} />
      ))}
    </>
  );
}
