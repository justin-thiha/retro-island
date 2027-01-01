import { useEffect, useId, useImperativeHandle, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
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
  MeshToonMaterial,
  Object3D,
  Vector3,
  type AnimationAction,
  type Mesh,
} from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { ACTS, MOVING, seededRng, stepIdle, type ActName, type IdleState } from './idle';
import { locomotion, type Locomotion, type Motion } from './locomotion';
import { chimneyOffset, DOOR_SHADE, HOUSE, IDLE, ROOF_SHADE, type Preset } from './preset';
import { PALETTE } from '../look/palette';
import { GRADIENT } from '../look/toon';
import { REACH } from './armPose';
import { useHouseHeadModel } from './arms';
import { cullAsOne } from './cullBound';
import { flagRaisers, heldItems, Holder, REST_SPREAD, type HeldKind } from './hold';
import { hasMarks, Marks, NameTag, showTag } from './NameTags';
import { mergeBody, type MergedBody, type Paint } from './mergedBody';
import { PUFF_RADIUS, smokers, type Smoker } from './Smoke';
import type { PlayerId } from '../../retro/types';
import type { ToyKind } from '../../toys/model';
import type { ShownReaction } from '../useRetroView';

const FADE = 0.2;
/** Where the jump clip's take-off squash ends: the physics already did the take-off, so the clip starts in the air. */
const JUMP_START = 0.16;
const GLOW_BOOST = 0.65;
const CARD = new Color(PALETTE.card);
const LOOPS: readonly Locomotion[] = ['idle', 'walk', 'run', 'jump'];
const ONE_SHOTS = [...ACTS, ...ACTS.filter((a) => IDLE.acts[a].sided).map((a) => `${a}_mirror`), 'blink'];

/**
 * Below the board and the HUD (z-index 10): drei's default stacks an Html from 16777271 down,
 * which would draw tags and hands over the open board.
 */
const UNDER_THE_BOARD: [number, number] = [9, 0];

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
  readonly armR: Object3D;
  readonly holder: Holder;
  readonly body: MergedBody;
  readonly lidBone: Object3D;
  readonly glass: MeshToonMaterial;
  readonly bubbles: readonly Object3D[];
  readonly puffs: readonly Object3D[];
  readonly smoker: Smoker;
  readonly chimneyTop: Vector3;
  readonly tagY: number;
  readonly dispose: () => void;
}

/** Which of the model's meshes a preset wears, and as what. */
function wornBy(root: Object3D, preset: Preset) {
  const under = (name: string) => new Set<Object3D>(findNode(root, name).getObjectsByProperty('isMesh', true));
  const lids = under(`Lids_${preset.eyeStyle}`);
  const chimney = under('Chimney');
  const worn = new Set(['Body', 'House', `Eyes_${preset.eyeStyle}`, `Door_${preset.doorStyle}`].flatMap((name) => [...under(name)]));
  return (mesh: Mesh) => (lids.has(mesh) ? 'lids' : chimney.has(mesh) ? 'chimney' : worn.has(mesh) ? 'body' : null);
}

function buildInstance(gltf: GLTFLike, preset: Preset): Instance {
  const root = cloneSkinned(gltf.scene);
  const colour = new Color(preset.colour);
  const glass = new MeshToonMaterial({ color: '#9CCBE0', emissive: '#FFD27A', emissiveIntensity: preset.glow, gradientMap: GRADIENT });
  const colours: Record<Paint, Color> = {
    Tint: colour,
    Roof: colour.clone().multiplyScalar(ROOF_SHADE),
    Door: colour.clone().multiplyScalar(DOOR_SHADE),
    Trim: new Color(preset.trim),
    Glass: new Color('#ffffff'),
  };

  const head = findNode(root, 'head');
  const chimney = findNode(root, 'Chimney');
  chimney.position.set(...chimneyOffset(preset.chimneyX));
  const chimneyTop = chimney.position.clone().add(findNode(chimney, 'ChimneyTop').position);
  const body = mergeBody(root, wornBy(root, preset), colours, glass);
  cullAsOne(root);

  const side = preset.chimneyX >= 0 ? -1 : 1;
  const cloud = new Group();
  cloud.position.set(side * HOUSE.width * 0.62, HOUSE.height * 1.05, HOUSE.depth * 0.3);
  const bubbles = BUBBLES.map(([x, y, r, wave]) => {
    const b = new Object3D();
    b.position.set(side * x, y, 0);
    b.userData = { r: r / PUFF_RADIUS, wave, y0: y };
    b.visible = false;
    cloud.add(b);
    return b;
  });
  head.add(cloud);

  const puffs = Array.from({ length: PUFF_POOL }, () => {
    const p = new Object3D();
    p.visible = false;
    p.userData.age = 0;
    head.add(p);
    return p;
  });

  const armR = findNode(root, 'arm.R');
  return {
    root,
    head,
    armR,
    holder: new Holder({ hips: findNode(root, 'hips'), R: armR, L: findNode(root, 'arm.L') }),
    body,
    lidBone: findNode(root, preset.eyeStyle === 'arched' ? 'lid_arched.L' : 'lid.L'),
    glass,
    bubbles,
    puffs,
    smoker: { head, puffs: [...bubbles, ...puffs] },
    chimneyTop,
    tagY: head.position.y + HOUSE.height + HOUSE.width * HOUSE.roofPitch + HOUSE.chimneyHeight + 0.35,
    dispose: () => {
      body.dispose();
      glass.dispose();
    },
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
  /** Draws the body `tall` times its height, as wide as that makes it, and tinted this much towards `card`. A tinted one stands still. */
  press(tall: number, tint: number): void;
}

export interface CharacterInfo {
  name: string;
  colour: string;
  locomotion: Locomotion;
  act: string | null;
  actProgress: number | null;
  /** Seconds of animation played; it stands still while the body is hidden. */
  time: number;
  /** The right mitten's centre in the world, read from its bone, and the ground between the feet. */
  mitten: [number, number, number];
  feet: [number, number, number];
  /** The drawn body's height against its own, and how far it is tinted towards `card`. */
  tall: number;
  tint: number;
  /** Blend weight of the current locomotion clip, 1 once its cross-fade has ended. */
  weight: number;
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
  /** The facilitator: the tag says so after the name. */
  leads?: boolean;
  /** Beside the name on the tag; takes pointer events only if it asks for them itself. */
  tagAction?: ReactNode;
  /** Draws a raised hand above where the tag sits (T69). */
  hand?: boolean;
  /** Draws a reaction there too (T68). */
  reaction?: ShownReaction | null;
  /** The player id: names the body in `heldItems`, and is the hand's data attribute for the verify harness. */
  playerId?: PlayerId;
  /** The toy the hands carry; empty ones may hold up a flag instead (`flagRaisers`). Idle acts wait meanwhile, because a head tilt would hit it. */
  holds?: ToyKind | null;
  /** Draws the tag, the hand and the reaction in the shared overlay (NameTags) in place of a DOM root each. */
  oneTagOverlay?: boolean;
  /** Runs the idle scheduler while standing. */
  idleActs?: boolean;
  /** Skips all of its animation; the first frame shown again is a settled pose. */
  hidden?: boolean;
  ref?: Ref<HouseHeadHandle>;
}

export function HouseHead({ preset, moving, running, airborne, name, tag = true, leads = false, tagAction = null, hand = false, reaction = null, playerId, holds = null, oneTagOverlay = false, idleActs = true, hidden = false, ref }: HouseHeadProps) {
  const gltf = useHouseHeadModel() as unknown as GLTFLike;
  const inst = useMemo(() => buildInstance(gltf, preset), [gltf, preset]);
  const rig = useMemo(() => buildRig(inst, clipsOf(gltf)), [inst, gltf]);
  const loco = locomotion({ moving, running, airborne });
  const current = useRef({ loco, idleActs, name, holds });
  current.current = { loco, idleActs, name, holds };
  const anim = useRef({
    shown: 'idle' as Locomotion,
    idle: MOVING as IdleState,
    rng: seededRng(Math.floor(Math.random() * 2 ** 32)),
    act: null as AnimationAction | null,
    held: null as HeldKind | null,
    puffClock: 0,
    stale: false,
    tint: 0,
  });
  // drei Html mounted in the same commit as the Canvas races its own root unmount and is left empty, so the tag mounts one commit later.
  const [tagReady, setTagReady] = useState(false);
  useEffect(() => setTagReady(true), []);

  const group = useRef<Group>(null);
  const face = useMemo(() => ({ name, playerId, tag, leads, action: tagAction, hand, reaction }), [name, playerId, tag, leads, tagAction, hand, reaction]);
  const key = useId();
  useEffect(() => {
    if (oneTagOverlay && (face.tag || hasMarks(face))) return showTag({ key, face, body: group, y: inst.tagY });
  }, [oneTagOverlay, key, face, inst]);

  useEffect(() => {
    const s = anim.current;
    s.shown = 'idle';
    s.act = null;
    rig.loops.idle.play();
    smokers.add(inst.smoker);
    // Reversible, so StrictMode's second mount reuses the same actions and materials.
    return () => {
      smokers.delete(inst.smoker);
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

  const stopActs = () => {
    for (const a of rig.oneShots.values()) if (a.isRunning()) a.fadeOut(FADE);
    anim.current.act = null;
  };

  useImperativeHandle(
    ref,
    () => ({
      play: (name, mirror = false) => play(mirror && name !== 'blink' && IDLE.acts[name].sided ? `${name}_mirror` : name),
      press: (tall, tint) => {
        const wide = 1 / Math.sqrt(tall);
        inst.root.scale.set(wide, tall, wide);
        inst.body.tint(CARD, tint);
        anim.current.tint = tint;
      },
    }),
    [rig],
  );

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
    if (loco !== 'idle') stopActs();
  }, [loco, rig]);

  useEffect(() => {
    if (!playerId) return;
    return () => void heldItems.delete(playerId);
  }, [playerId]);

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
        time: rig.mixer.time,
        mitten: inst.armR.localToWorld(new Vector3(-Math.sin(REST_SPREAD) * REACH, -Math.cos(REST_SPREAD) * REACH, 0)).toArray(),
        feet: inst.root.getWorldPosition(new Vector3()).toArray(),
        tall: inst.root.scale.y,
        tint: anim.current.tint,
        weight: rig.loops[current.current.loco].getEffectiveWeight(),
      };
    };
    live.add(info);
    window.__characters = () => [...live].map((f) => f());
    return () => {
      live.delete(info);
      if (live.size === 0) delete window.__characters;
    };
  }, [preset, rig]);

  useFrame((_, delta) => {
    const s = anim.current;
    if (hidden) {
      s.stale = true;
      if (playerId) heldItems.delete(playerId);
      return;
    }
    inst.holder.lift();
    if (s.stale) {
      // Cross-fades begun while hidden are still at their start; a fade ends only once its time has passed.
      s.stale = false;
      rig.mixer.update(FADE * 1.01);
    }
    const dt = s.tint ? 0 : Math.min(delta, 0.1);
    const { loco: now, idleActs: acts, holds: toy } = current.current;
    const held = toy ?? (playerId && flagRaisers.has(playerId) ? 'flag' : null);
    if (held && !s.held) stopActs();
    s.held = held;
    const step = stepIdle(s.idle, dt, s.rng, acts && !held && now === 'idle');
    s.idle = step.state;
    for (const e of step.events) play(e.kind === 'blink' ? 'blink' : e.mirror ? `${e.name}_mirror` : e.name);

    rig.mixer.update(dt);
    const item = inst.holder.pose(held, dt);
    if (playerId && item) heldItems.set(playerId, item);
    else if (playerId) heldItems.delete(playerId);
    inst.body.lidsShown = inst.lidBone.scale.y > 0.02;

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
    <group ref={group}>
      <primitive object={inst.root} />
      {tag && tagReady && !oneTagOverlay && (
        // The click that captures the mouse must reach the canvas through the tag.
        <Html position={[0, inst.tagY, 0]} center zIndexRange={UNDER_THE_BOARD} style={{ pointerEvents: 'none' }}>
          <NameTag {...face} />
        </Html>
      )}
      {hasMarks(face) && tagReady && !oneTagOverlay && (
        <Html position={[0, inst.tagY, 0]} center zIndexRange={UNDER_THE_BOARD} style={{ pointerEvents: 'none' }}>
          <Marks {...face} />
        </Html>
      )}
    </group>
  );
}
