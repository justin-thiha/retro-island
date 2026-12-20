import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import {
  AdditiveAnimationBlendMode,
  AnimationClip,
  AnimationMixer,
  AnimationUtils,
  Color,
  Group,
  LoopOnce,
  Mesh,
  MeshToonMaterial,
  SphereGeometry,
  Vector3,
  type AnimationAction,
  type Object3D,
} from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { ACTS, MOVING, seededRng, stepIdle, type ActName, type IdleState } from './idle';
import { locomotion, type Locomotion, type Motion } from './locomotion';
import { chimneyOffset, DOOR_SHADE, HOUSE, IDLE, ROOF_SHADE, type Preset } from './preset';
import { NO_INK } from '../look/InkHull';
import { GRADIENT } from '../look/toon';
import { tintMaterial, useHouseHeadModel } from './arms';

const FADE = 0.2;
/** Where the jump clip's take-off squash ends: the physics already did the take-off, so the clip starts in the air. */
const JUMP_START = 0.16;
const GLOW_BOOST = 0.65;
const STYLES = ['square', 'round', 'arched'] as const;
const LOOPS: readonly Locomotion[] = ['idle', 'walk', 'run', 'jump'];
const ONE_SHOTS = [...ACTS, ...ACTS.filter((a) => IDLE.acts[a].sided).map((a) => `${a}_mirror`), 'blink'];

const TAG_STYLE = {
  padding: '2px 8px',
  borderRadius: 6,
  background: 'rgb(255 248 238 / 0.9)',
  color: '#2b2a33',
  font: '600 13px system-ui, sans-serif',
  whiteSpace: 'nowrap',
} as const;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const c = clamp01(x);
  return c * c * (3 - 2 * c);
};
const backOut = (x: number) => {
  const c = clamp01(x) - 1;
  return 1 + 2.70158 * c ** 3 + 1.70158 * c ** 2;
};
const env = (p: number, a: number, b: number) => (p < a ? smooth(p / a) : p > b ? 1 - smooth((p - b) / (1 - b)) : 1);

// Smoke is translucent, like water, so it is never inked.
const SMOKE = new MeshToonMaterial({ color: '#F4F1EA', transparent: true, opacity: 0.85, gradientMap: GRADIENT });
const PUFF = new SphereGeometry(0.05, 8, 6);
// [x, y, radius, wave] from art/house-head/lab.html buildCharacter.
const BUBBLES = [
  [0, 0, 0.028, 0],
  [0.07, 0.09, 0.042, 1],
  [0.17, 0.22, 0.07, 2],
  [0.25, 0.25, 0.058, 2],
  [0.12, 0.3, 0.055, 2],
] as const;
const PUFF_EVERY = 0.35;
const PUFF_LIFE = 1.6;
const PUFF_POOL = 5;

type GLTFLike = { scene: Object3D; animations: AnimationClip[] };

interface Clips {
  readonly loops: Record<Locomotion, AnimationClip>;
  readonly oneShots: ReadonlyMap<string, AnimationClip>;
}

const clipCache = new WeakMap<GLTFLike, Clips>();

function clipsOf(gltf: GLTFLike): Clips {
  const cached = clipCache.get(gltf);
  if (cached) return cached;
  const byName = (name: string) => {
    const clip = gltf.animations.find((c) => c.name === name);
    if (!clip) throw new Error(`house-head.glb has no ${name} clip`);
    return clip;
  };
  // The body's height comes from physics, so the jump clip keeps its pose and squash but not its lift.
  const jump = byName('jump').clone();
  for (const track of jump.tracks) {
    if (track.name !== 'hips.position') continue;
    for (let i = 1; i < track.values.length; i += 3) track.values[i] = 0;
  }
  const clips: Clips = {
    loops: { idle: byName('idle'), walk: byName('walk'), run: byName('run'), jump },
    oneShots: new Map(ONE_SHOTS.map((n) => [n, AnimationUtils.makeClipAdditive(byName(n).clone(), 0)])),
  };
  clipCache.set(gltf, clips);
  return clips;
}

function findNode(root: Object3D, name: string): Object3D {
  let found: Object3D | undefined;
  root.traverse((o) => {
    if (!found && o.userData.name === name) found = o;
  });
  if (!found) throw new Error(`house-head.glb has no ${name} node`);
  return found;
}

interface Instance {
  readonly root: Object3D;
  readonly head: Object3D;
  readonly lids: Object3D;
  readonly lidBone: Object3D;
  readonly glass: MeshToonMaterial;
  readonly bubbles: readonly Mesh[];
  readonly puffs: readonly Mesh[];
  readonly chimneyTop: Vector3;
  readonly tagY: number;
  readonly dispose: () => void;
}

function buildInstance(gltf: GLTFLike, preset: Preset): Instance {
  const root = cloneSkinned(gltf.scene);
  const colour = new Color(preset.colour);
  const toon = tintMaterial;
  const glass = new MeshToonMaterial({ color: '#9CCBE0', emissive: '#FFD27A', emissiveIntensity: preset.glow, gradientMap: GRADIENT });
  const materials: Record<string, MeshToonMaterial> = {
    Tint: toon(colour),
    Roof: toon(colour.clone().multiplyScalar(ROOF_SHADE)),
    Door: toon(colour.clone().multiplyScalar(DOOR_SHADE)),
    Trim: toon(preset.trim),
    Glass: glass,
  };

  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const m = materials[(o.material as { name: string }).name];
    if (!m) throw new Error(`house-head.glb mesh ${o.name} has an unknown material`);
    o.material = m;
    // Skinned bounds go stale as the clips move the bones; a dozen characters are cheap to always draw.
    o.frustumCulled = false;
    o.castShadow = true;
  });

  for (const style of STYLES) {
    findNode(root, `Eyes_${style}`).visible = style === preset.eyeStyle;
    findNode(root, `Lids_${style}`).visible = false;
    findNode(root, `Door_${style}`).visible = style === preset.doorStyle;
  }

  const head = findNode(root, 'head');
  const chimney = findNode(root, 'Chimney');
  chimney.position.set(...chimneyOffset(preset.chimneyX));
  const chimneyTop = chimney.position.clone().add(findNode(chimney, 'ChimneyTop').position);

  const side = preset.chimneyX >= 0 ? -1 : 1;
  const cloud = new Group();
  cloud.position.set(side * HOUSE.width * 0.62, HOUSE.height * 1.05, HOUSE.depth * 0.3);
  const bubbles = BUBBLES.map(([x, y, r, wave]) => {
    const b = new Mesh(PUFF, SMOKE);
    b.position.set(side * x, y, 0);
    b.userData = { r: r / 0.05, wave, y0: y };
    b.visible = false;
    b.layers.set(NO_INK);
    cloud.add(b);
    return b;
  });
  head.add(cloud);

  const puffs = Array.from({ length: PUFF_POOL }, () => {
    const p = new Mesh(PUFF, SMOKE);
    p.visible = false;
    p.layers.set(NO_INK);
    p.userData.age = 0;
    head.add(p);
    return p;
  });

  return {
    root,
    head,
    lids: findNode(root, `Lids_${preset.eyeStyle}`),
    lidBone: findNode(root, preset.eyeStyle === 'arched' ? 'lid_arched.L' : 'lid.L'),
    glass,
    bubbles,
    puffs,
    chimneyTop,
    tagY: head.position.y + HOUSE.height + HOUSE.width * HOUSE.roofPitch + HOUSE.chimneyHeight + 0.35,
    dispose: () => Object.values(materials).forEach((m) => m.dispose()),
  };
}

interface Rig {
  readonly mixer: AnimationMixer;
  readonly loops: Record<Locomotion, AnimationAction>;
  readonly oneShots: ReadonlyMap<string, AnimationAction>;
}

function buildRig(inst: Instance, clips: Clips): Rig {
  const mixer = new AnimationMixer(inst.root);
  const loops = Object.fromEntries(LOOPS.map((l) => [l, mixer.clipAction(clips.loops[l])])) as Record<Locomotion, AnimationAction>;
  loops.jump.setLoop(LoopOnce, 1);
  loops.jump.clampWhenFinished = true;
  const oneShots = new Map(
    [...clips.oneShots].map(([name, clip]) => {
      const action = mixer.clipAction(clip, undefined, AdditiveAnimationBlendMode);
      action.setLoop(LoopOnce, 1);
      return [name, action] as const;
    }),
  );
  return { mixer, loops, oneShots };
}

export type OneShot = ActName | 'blink';

export interface HouseHeadHandle {
  /** Plays an act (mirrored for the other side) or a blink now, as the idle scheduler would. */
  play(name: OneShot, mirror?: boolean): void;
}

export interface CharacterInfo {
  name: string;
  colour: string;
  locomotion: Locomotion;
  act: string | null;
  actProgress: number | null;
}

const live = new Set<() => CharacterInfo>();

declare global {
  interface Window {
    __characters?: () => CharacterInfo[];
  }
}

interface HouseHeadProps extends Motion {
  preset: Preset;
  name: string;
  /** Draws the name tag; off for your own body. */
  tag?: boolean;
  /** Runs the idle scheduler while standing. */
  idleActs?: boolean;
  ref?: Ref<HouseHeadHandle>;
}

export function HouseHead({ preset, moving, running, airborne, name, tag = true, idleActs = true, ref }: HouseHeadProps) {
  const gltf = useHouseHeadModel() as unknown as GLTFLike;
  const inst = useMemo(() => buildInstance(gltf, preset), [gltf, preset]);
  const rig = useMemo(() => buildRig(inst, clipsOf(gltf)), [inst, gltf]);
  const loco = locomotion({ moving, running, airborne });
  const current = useRef({ loco, idleActs, name });
  current.current = { loco, idleActs, name };
  const anim = useRef({
    shown: 'idle' as Locomotion,
    idle: MOVING as IdleState,
    rng: seededRng(Math.floor(Math.random() * 2 ** 32)),
    act: null as AnimationAction | null,
    puffClock: 0,
  });
  // drei Html mounted in the same commit as the Canvas races its own root unmount and is left empty, so the tag mounts one commit later.
  const [tagReady, setTagReady] = useState(false);
  useEffect(() => setTagReady(true), []);

  useEffect(() => {
    const s = anim.current;
    s.shown = 'idle';
    s.act = null;
    rig.loops.idle.play();
    // Reversible, so StrictMode's second mount reuses the same actions and materials.
    return () => {
      rig.mixer.stopAllAction();
      inst.dispose();
    };
  }, [rig, inst]);

  const play = (clip: string) => {
    const action = rig.oneShots.get(clip);
    if (!action) return;
    action.reset().play();
    if (clip === 'blink') return;
    const s = anim.current;
    if (s.act && s.act !== action) s.act.fadeOut(FADE);
    s.act = action;
  };

  useImperativeHandle(ref, () => ({ play: (name, mirror = false) => play(mirror && name !== 'blink' && IDLE.acts[name].sided ? `${name}_mirror` : name) }), [rig]);

  useEffect(() => {
    const s = anim.current;
    if (s.shown === loco) return;
    const from = rig.loops[s.shown];
    const to = rig.loops[loco];
    to.reset();
    if (loco === 'jump') to.time = JUMP_START * to.getClip().duration;
    to.play();
    from.crossFadeTo(to, FADE, false);
    s.shown = loco;
    if (loco !== 'idle') {
      for (const a of rig.oneShots.values()) if (a.isRunning()) a.fadeOut(FADE);
      s.act = null;
    }
  }, [loco, rig]);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const info = (): CharacterInfo => {
      const { act } = anim.current;
      const running = act?.isRunning() ? act : null;
      return {
        name: current.current.name,
        colour: preset.colour,
        locomotion: current.current.loco,
        act: running?.getClip().name ?? null,
        actProgress: running ? running.time / running.getClip().duration : null,
      };
    };
    live.add(info);
    window.__characters = () => [...live].map((f) => f());
    return () => {
      live.delete(info);
      if (live.size === 0) delete window.__characters;
    };
  }, [preset]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const s = anim.current;
    const { loco: now, idleActs: acts } = current.current;
    const step = stepIdle(s.idle, dt, s.rng, acts && now === 'idle');
    s.idle = step.state;
    for (const e of step.events) play(e.kind === 'blink' ? 'blink' : e.mirror ? `${e.name}_mirror` : e.name);

    rig.mixer.update(dt);
    inst.lids.visible = inst.lidBone.scale.y > 0.02;

    const clip = s.act?.isRunning() ? s.act.getClip().name : null;
    const dream = clip?.startsWith('daydream') ? s.act!.time / s.act!.getClip().duration : -1;
    inst.glass.emissiveIntensity = preset.glow + (dream >= 0 ? GLOW_BOOST * env(dream, 0.2, 0.86) : 0);
    for (const b of inst.bubbles) {
      const { r, wave, y0 } = b.userData as { r: number; wave: number; y0: number };
      const k = dream < 0 ? 0 : backOut((dream - 0.22 - wave * 0.08) / 0.1) * (1 - smooth((dream - 0.84) / 0.1));
      b.visible = k > 0.001;
      b.scale.setScalar(Math.max(0.0001, k * r));
      b.position.y = y0 + Math.sin(performance.now() / 500 + r) * 0.01 * k;
    }

    s.puffClock += dt;
    let spawn = s.puffClock > PUFF_EVERY;
    if (spawn) s.puffClock = 0;
    for (const p of inst.puffs) {
      if (p.visible) {
        const age = (p.userData.age as number) + dt;
        p.userData.age = age;
        p.position.y += dt * 0.25;
        p.position.x += dt * 0.06;
        p.scale.setScalar(1 + age * 1.6);
        if (age > PUFF_LIFE) p.visible = false;
      } else if (spawn) {
        spawn = false;
        p.visible = true;
        p.userData.age = 0;
        p.position.copy(inst.chimneyTop);
        p.scale.setScalar(1);
      }
    }
  });

  return (
    <group>
      <primitive object={inst.root} />
      {tag && tagReady && (
        // The click that captures the mouse must reach the canvas through the tag.
        <Html position={[0, inst.tagY, 0]} center style={{ pointerEvents: 'none' }}>
          <span style={TAG_STYLE}>{name}</span>
        </Html>
      )}
    </group>
  );
}
