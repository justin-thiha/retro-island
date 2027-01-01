import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Euler, Group, Mesh, Quaternion, Vector3, type Object3D, type PerspectiveCamera } from 'three';
import spec from '../../../art/house-head/spec.json';
import { fpArms, GESTURE_SECONDS, SIDES, type ArmsState, type Gesture, type Hold, type Side } from '../character/armPose';
import { armGeometry, tintMaterial, useHouseHeadModel } from '../character/arms';
import { locomotion, type Locomotion, type Motion } from '../character/locomotion';
import type { Preset } from '../character/preset';
import type { Vec3 } from '../vec3';

export interface HandsDevSnapshot {
  readonly visible: boolean;
  readonly loco: Locomotion;
  readonly hold: Hold;
  readonly gesture: Gesture | null;
  /** Mitten centres in camera space, R then L. */
  readonly hands: readonly [Vec3, Vec3];
  readonly anchor: Vec3 | null;
}

declare global {
  interface Window {
    __hands?: () => HandsDevSnapshot;
  }
}

const B = spec.base.body;
const T = B.limbThickness;
/** Every frame's camera-space anchor, for the held object; null with empty hands or out of first person. */
let anchor: Vector3 | null = null;

/** Where a first-person held object's centre sits this frame, in camera space, or null. */
export function firstPersonAnchor(): Vec3 | null {
  return anchor;
}

/** Every frame's right mitten in camera space; null out of first person. */
let mitten: Vec3 | null = null;

/** Where the first-person right hand is this frame, in camera space, or null. */
export function firstPersonMitten(): Vec3 | null {
  return mitten;
}

// The mitten centre in the bone frame (build.py: hand at -span - T * 0.35, then the rest
// spread), turned to face the way the camera looks: the chibi faces +z, the camera -z.
function restHand(s: -1 | 1): Vector3 {
  const span = Math.max(0.05, B.armLength - T * 1.1);
  return new Vector3(0, -span - T * 0.35, T * 0.05)
    .applyEuler(new Euler(0, 0, s * B.armSpread))
    .applyEuler(new Euler(0, Math.PI, 0))
    .normalize();
}

interface HandsProps {
  preset: Preset;
  visible: boolean;
  /** The local player's movement state, as their own third-person body animates from it. */
  motion: RefObject<Motion>;
  hold: Hold;
  /** Bumped with each new gesture; the latest one plays. */
  gesture: { readonly kind: Gesture; readonly at: number } | null;
}

/**
 * The player's own house-head arms, seen from inside: the Body mesh's arm and mitten in the
 * preset's toon colour, inked like the rest of the character. Runs after the camera rig
 * (priority 0.5) and before the render (InkHull, priority 1), so it never lags the view.
 */
export function Hands({ preset, visible, motion, hold, gesture }: HandsProps) {
  const gltf = useHouseHeadModel() as unknown as { scene: Object3D };
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);
  const root = useRef<Group>(null);
  const material = useMemo(() => tintMaterial(preset.colour), [preset.colour]);
  const arms = useMemo(
    () =>
      SIDES.map(({ side, s }) => {
        const pivot = new Group();
        const mesh = new Mesh(armGeometry(gltf.scene, side), material);
        mesh.rotation.y = Math.PI;
        mesh.frustumCulled = false;
        mesh.name = `fp-arm-${side}`;
        pivot.add(mesh);
        return { side, s, pivot, rest: restHand(s) };
      }),
    [gltf, material],
  );
  const clock = useRef({ loco: 'idle' as Locomotion, since: 0, now: 0 });
  const last = useRef<HandsDevSnapshot | null>(null);
  const live = useRef({ visible, hold, gesture });
  live.current = { visible, hold, gesture };

  useEffect(
    () => () => {
      material.dispose();
      for (const a of arms) (a.pivot.children[0] as Mesh).geometry.dispose();
      anchor = null;
      mitten = null;
    },
    [arms, material],
  );

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    window.__hands = () => last.current!;
    return () => {
      delete window.__hands;
    };
  }, []);

  const scratch = useMemo(() => ({ dir: new Vector3(), q: new Quaternion() }), []);

  useFrame((_, delta) => {
    const c = clock.current;
    c.now += Math.min(delta, 0.1);
    const loco = locomotion(motion.current);
    if (loco !== c.loco) {
      c.loco = loco;
      c.since = c.now;
    }
    const { visible: shown, hold: holding, gesture: g } = live.current;
    const age = g ? (performance.now() - g.at) / 1000 : 0;
    const state: ArmsState = {
      loco,
      locoTime: c.now - c.since,
      hold: holding,
      gesture: g && age < GESTURE_SECONDS[g.kind] ? { kind: g.kind, age } : null,
    };
    const pose = fpArms(state, { fov: camera.fov, aspect: size.width / Math.max(1, size.height) });

    const group = root.current;
    if (group) {
      group.visible = shown;
      group.position.copy(camera.position);
      group.quaternion.copy(camera.quaternion);
    }
    for (const a of arms) {
      const arm = pose[a.side as Side];
      a.pivot.position.set(arm.shoulder.x, arm.shoulder.y, arm.shoulder.z);
      scratch.dir.set(arm.hand.x - arm.shoulder.x, arm.hand.y - arm.shoulder.y, arm.hand.z - arm.shoulder.z).normalize();
      a.pivot.quaternion.setFromUnitVectors(a.rest, scratch.dir);
      // Roll the thumb a little inwards, as hands at rest turn towards each other.
      a.pivot.quaternion.premultiply(scratch.q.setFromAxisAngle(scratch.dir, a.s * 0.35));
    }
    anchor = shown && pose.anchor ? (anchor ?? new Vector3()).set(pose.anchor.x, pose.anchor.y, pose.anchor.z) : null;
    mitten = shown ? pose.R.hand : null;
    last.current = { visible: shown, loco, hold: holding, gesture: state.gesture?.kind ?? null, hands: [pose.R.hand, pose.L.hand], anchor: pose.anchor };
  }, 0.5);

  return (
    <group ref={root} visible={visible}>
      {arms.map((a) => (
        <primitive key={a.side} object={a.pivot} />
      ))}
    </group>
  );
}
