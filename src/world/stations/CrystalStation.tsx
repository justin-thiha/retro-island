import { Suspense, useLayoutEffect, useMemo, useRef } from 'react';
import { Text } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Quaternion,
  TorusGeometry,
  Vector3,
  type Group,
  type Mesh,
  type ShaderMaterial,
} from 'three';
import FONT from '@fontsource/fredoka/files/fredoka-latin-600-normal.woff?url';
import type { PlayerView } from '../../retro/project';
import { markInteractable } from '../aim';
import type { Ground } from '../ground/ground';
import { noInk } from '../look/InkHull';
import { roleOf, type PaletteRole } from '../look/palette';
import { place } from '../look/KitInstances';
import type { Prop } from '../look/scenery';
import { cardAccent, cardBody, paintedParts, type PartPaint } from '../look/shapes';
import { toonMaterial } from '../look/toon';
import { cubePainter } from './cubeColour';
import { CARD_SIZE, FLIGHT_MS, flightPoint, plinth, projectable, projectionCentre, SOCKET_HEIGHT, type Flight, type Plinth } from './crystal';
import { BLOCK_SIZE } from './layout';
import type { StationProps } from './registry';
import { CRYSTAL } from './station';

const { w: CARD_W, h: CARD_H } = CARD_SIZE;
/** Type and margins scale with the card, from the sizes first drawn on a 44 m card. */
const K = CARD_W / 44;
const GLOW = 1.8 * K;
const CRYSTAL_RADIUS = 0.8;
const CRYSTAL_RISE = 1.3;
const CYAN = '#7FE6FF';
const SWING_RATE = 5;

/**
 * A low-poly stone collar from the ground to the crystal: a flat top, a bevel, and a foot
 * whose corners each follow the ground under them and sink into it, so it never floats.
 * Coordinates are relative to the top's centre.
 */
function plinthGeometry(p: Plinth, centre: { x: number; z: number }): BufferGeometry {
  const n = p.foot.length;
  const top = (k: number) => {
    const a = (k / n) * Math.PI * 2;
    return [Math.cos(a) * 1.15, 0, Math.sin(a) * 1.15] as const;
  };
  const foot = (k: number) => {
    const f = p.foot[k % n]!;
    return [f.x - centre.x, f.y - p.top, f.z - centre.z] as const;
  };
  const positions: number[] = [];
  const tri = (...v: (readonly [number, number, number])[]) => v.forEach((q) => positions.push(...q));
  for (let k = 0; k < n; k++) {
    tri([0, 0, 0], top(k + 1), top(k));
    tri(top(k), top(k + 1), foot(k));
    tri(top(k + 1), foot(k + 1), foot(k));
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  g.computeVertexNormals();
  return g;
}

// A revealed card block, body and column accent in one mesh, so a lone cube is one draw.
// One geometry per column and body colour (T49): five colours by at most seventeen bodies.
const BLOCKS = new Map<string, BufferGeometry>();
function blockGeometry(accent: PaletteRole, body: string): BufferGeometry {
  const key = `${accent}|${body}`;
  let g = BLOCKS.get(key);
  if (!g) {
    g = paintedParts([
      [cardBody(BLOCK_SIZE), body as PartPaint],
      [cardAccent(BLOCK_SIZE, true), accent],
    ]);
    BLOCKS.set(key, g);
  }
  return g;
}
const BLOCK_MATERIAL = toonMaterial('white', { vertexColors: true });

export function plinthProp(ground: Ground): Prop {
  const { x, z } = CRYSTAL.position;
  const base = plinth(ground.heightAt);
  return { shape: paintedParts([[plinthGeometry(base, CRYSTAL.position), 'rock']]), at: [place(x, base.top, z)] };
}

/** The ring the socketed cube turns over. */
export function socketProp(ground: Ground): Prop {
  const { x, z } = CRYSTAL.position;
  const y = plinth(ground.heightAt).top + SOCKET_HEIGHT - BLOCK_SIZE / 2 - 0.08;
  return { shape: paintedParts([[new TorusGeometry(0.95, 0.12, 8, 24), 'cliff']]), at: [place(x, y, z, 0, 1, [Math.PI / 2, 0])] };
}

/** The crystal, the cube in its socket, cubes in flight, and the projection above. */
export function CrystalStation({ view, ground, crystal }: StationProps) {
  const { x, z } = CRYSTAL.position;
  const base = useMemo(() => plinth(ground.heightAt), [ground]);
  const card = view.cards.find((c) => c.id === view.crystal);
  const arriving = card !== undefined && crystal.flights.some((f) => f.card === card.id);
  const paint = useMemo(() => cubePainter(view), [view]);
  const bodyOf = (id: string) => paint({ id, author: view.cards.find((c) => c.id === id)?.author });
  return (
    <>
      <group name="crystal" position={[x, base.top, z]}>
        <mesh
          name="crystal-body"
          position={[0, CRYSTAL_RISE, 0]}
          scale={[1, 1.5, 1]}
          material={toonMaterial('shallows', { emissive: 0.45 })}
          onUpdate={noInk}
        >
          <octahedronGeometry args={[CRYSTAL_RADIUS]} />
        </mesh>
        <group name="crystal-socket" position={[0, SOCKET_HEIGHT, 0]}>
          {card && !arriving && <SocketCube id={card.id} accent={roleOf(view.format, card.column)} body={bodyOf(card.id)} />}
        </group>
      </group>
      <Beam visible={card !== undefined} from={{ x, y: base.top + SOCKET_HEIGHT + BLOCK_SIZE / 2, z }} />
      {crystal.flights.map((f) => (
        <Flyer key={`${f.card}:${f.startedAt}`} flight={f} accent={roleOf(view.format, f.column)} body={bodyOf(f.card)} />
      ))}
      <Suspense fallback={null}>
        <Projection view={view} ground={ground} />
      </Suspense>
    </>
  );
}

function SocketCube({ id, accent, body }: { id: string; accent: PaletteRole; body: string }) {
  const mesh = useRef<Mesh>(null);
  useLayoutEffect(() => {
    if (mesh.current) markInteractable(mesh.current, { kind: 'card', id });
  }, [id]);
  useFrame((_, dt) => {
    if (mesh.current) mesh.current.rotation.y += dt * 0.6;
  });
  return (
    <mesh ref={mesh} name="crystal-cube" geometry={blockGeometry(accent, body)} material={BLOCK_MATERIAL} castShadow />
  );
}

function Flyer({ flight, accent, body }: { flight: Flight; accent: PaletteRole; body: string }) {
  const mesh = useRef<Mesh>(null);
  useFrame(() => {
    const m = mesh.current;
    if (!m) return;
    const p = flightPoint(flight, (performance.now() - flight.startedAt) / FLIGHT_MS);
    m.position.set(p.x, p.y, p.z);
  });
  const start = flight.from;
  return (
    <mesh
      ref={mesh}
      name="crystal-flyer"
      userData={{ card: flight.card }}
      position={[start.x, start.y, start.z]}
      geometry={blockGeometry(accent, body)}
      material={BLOCK_MATERIAL}
      castShadow
    />
  );
}

const BEAM_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    vUv = uv;
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vView = view.xyz;
    gl_Position = projectionMatrix * view;
  }
`;

const BEAM_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uDetail;
  uniform vec3 uColor;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vView;
  const float WRAP = 14.0;
  float hash(vec2 p) {
    p.x = mod(p.x, WRAP);
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  void main() {
    float facing = abs(dot(normalize(vNormal), normalize(-vView)));
    float soft = facing * facing * (1.0 - 0.55 * vUv.y);
    vec2 p = vec2(vUv.x * WRAP, vUv.y * 5.0 - uTime * 1.4);
    float streaks = mix(1.0, 0.45 + 0.9 * noise(p) * noise(vec2(p.x * 2.0, p.y * 2.3 + 7.0)), uDetail);
    float flicker = mix(1.0, 0.9 + 0.1 * sin(uTime * 29.0) * sin(uTime * 7.3 + 1.0), uDetail);
    gl_FragColor = vec4(uColor, 0.55 * soft * streaks * flicker);
    #include <colorspace_fragment>
  }
`;

/**
 * An additive cone from the socket to the card. R3F's performance regression (T22)
 * drops the noise and flicker to a plain gradient.
 */
function Beam({ visible, from }: { visible: boolean; from: { x: number; y: number; z: number } }) {
  const mesh = useRef<Mesh>(null);
  const material = useRef<ShaderMaterial>(null);
  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uDetail: { value: 1 }, uColor: { value: new Color(CYAN) } }), []);
  const scratch = useMemo(() => ({ up: new Vector3(0, 1, 0), dir: new Vector3(), q: new Quaternion() }), []);
  useFrame((state) => {
    const m = material.current;
    if (m) {
      m.uniforms.uTime!.value = state.clock.elapsedTime;
      m.uniforms.uDetail!.value = state.performance.current < 1 ? 0 : 1;
    }
    // A cone from the socket to the middle of this viewer's card as drawn, re-aimed as it swings.
    const beam = mesh.current;
    const card = state.scene.getObjectByName('projection');
    if (!beam) return;
    beam.visible = visible && card !== undefined;
    if (!card) return;
    const to = card.position;
    scratch.dir.set(to.x - from.x, to.y - from.y, to.z - from.z);
    const len = scratch.dir.length();
    scratch.q.setFromUnitVectors(scratch.up, scratch.dir.normalize());
    beam.quaternion.copy(scratch.q);
    beam.position.set((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
    beam.scale.set(1, len, 1);
  });
  return (
    <mesh ref={mesh} name="crystal-beam" visible={false} onUpdate={noInk}>
      <cylinderGeometry args={[CARD_H * 0.42, 0.3, 1, 32, 1, true]} />
      <shaderMaterial
        ref={material}
        vertexShader={BEAM_VERTEX}
        fragmentShader={BEAM_FRAGMENT}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={AdditiveBlending}
        side={DoubleSide}
        fog={false}
      />
    </mesh>
  );
}

const PANEL_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// The quad is the card plus a glow margin. Inside the card: paper, brightening toward
// the rim; outside: a glow that falls off with distance from the edge.
const PANEL_FRAGMENT = /* glsl */ `
  uniform vec2 uSize;
  uniform float uGlow;
  uniform float uCorner;
  uniform float uTime;
  uniform vec3 uPaper;
  uniform vec3 uEdge;
  varying vec2 vUv;
  void main() {
    vec2 half_ = uSize * 0.5;
    vec2 p = (vUv - 0.5) * (uSize + 2.0 * uGlow);
    vec2 q = abs(p) - half_ + uCorner;
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uCorner;
    float pulse = 0.85 + 0.15 * sin(uTime * 2.0);
    if (d < 0.0) {
      float rim = smoothstep(-1.5 * uCorner, 0.0, d);
      gl_FragColor = vec4(mix(uPaper, uEdge, rim * rim * 0.8 * pulse), 0.96);
    } else {
      float glow = pow(1.0 - clamp(d / uGlow, 0.0, 1.0), 2.0);
      gl_FragColor = vec4(uEdge, glow * 0.9 * pulse);
    }
    #include <colorspace_fragment>
  }
`;

/**
 * The projected card, hung behind the crystal near head height and turned about the
 * vertical toward this viewer, like a screen behind a projector. Fog is off, so it reads
 * across the ridge.
 */
function Projection({ view, ground }: { view: PlayerView; ground: Ground }) {
  const group = useRef<Group>(null);
  const panel = useRef<ShaderMaterial>(null);
  const card = view.cards.find((c) => c.id === view.crystal);
  const theme = card?.theme ? (view.themes.find((t) => t.id === card.theme)?.name ?? 'No theme') : 'No theme';
  const uniforms = useMemo(
    () => ({
      uSize: { value: [CARD_W, CARD_H] },
      uGlow: { value: GLOW },
      uCorner: { value: 0.8 * K },
      uTime: { value: 0 },
      uPaper: { value: new Color('#FFFDF6') },
      uEdge: { value: new Color(CYAN) },
    }),
    [],
  );
  const placed = useRef(false);
  useFrame((state, dt) => {
    const g = group.current;
    if (!g) return;
    const cam = state.camera.position;
    const at = projectionCentre(ground.heightAt, cam);
    // Eased, so the card glides when the slope swings it to a lower side, then settles.
    const k = placed.current ? 1 - Math.exp(-SWING_RATE * Math.min(dt, 0.25)) : 1;
    placed.current = true;
    g.position.set(g.position.x + (at.x - g.position.x) * k, g.position.y + (at.y - g.position.y) * k, g.position.z + (at.z - g.position.z) * k);
    g.rotation.y = Math.atan2(cam.x - g.position.x, cam.z - g.position.z);
    if (panel.current) panel.current.uniforms.uTime!.value = state.clock.elapsedTime;
  });
  return (
    <group ref={group} name="projection" visible={card !== undefined}>
      <mesh renderOrder={1} onUpdate={noInk}>
        <planeGeometry args={[CARD_W + 2 * GLOW, CARD_H + 2 * GLOW]} />
        <shaderMaterial
          ref={panel}
          vertexShader={PANEL_VERTEX}
          fragmentShader={PANEL_FRAGMENT}
          uniforms={uniforms}
          transparent
          depthWrite={false}
          side={DoubleSide}
          fog={false}
        />
      </mesh>
      <Text
        name="projection-theme"
        font={FONT}
        fontSize={1.9 * K}
        color="#2459B8"
        position={[0, CARD_H / 2 - 2.6 * K, 0.05 * K]}
        maxWidth={CARD_W - 4 * K}
        renderOrder={2}
        onUpdate={noInk}
      >
        <meshBasicMaterial attach="material" fog={false} toneMapped={false} />
        {card ? projectable(theme) : ''}
      </Text>
      <Text
        name="projection-text"
        font={FONT}
        fontSize={2.8 * K}
        lineHeight={1.15}
        color="#1D2433"
        position={[0, -1.2 * K, 0.05 * K]}
        maxWidth={CARD_W - 4 * K}
        textAlign="center"
        renderOrder={2}
        onUpdate={noInk}
      >
        <meshBasicMaterial attach="material" fog={false} toneMapped={false} />
        {card ? projectable(card.text) : ''}
      </Text>
    </group>
  );
}
