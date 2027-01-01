// Poses a house-head's arms on what it holds, over whatever clip is playing (issues #85 and #109).

import { Euler, Quaternion, Vector3, type Object3D } from 'three';
import spec from '../../../art/house-head/spec.json';
import type { PlayerId } from '../../retro/types';
import { HOLD, type Hold, type ToyKind } from '../../toys/model';

/** Seconds the arms take to reach a hold, or to leave it. */
const REACH_SECONDS = 0.15;
/** How far out the arm hangs from its bone in the mesh. */
export const REST_SPREAD = spec.base.body.armSpread;

/** What a body can hold: a toy, or the flag it holds up at an action. */
export type HeldKind = ToyKind | 'flag';

const HOLDS: Readonly<Record<HeldKind, Hold>> = { ...HOLD, flag: spec.hold.flag as unknown as Hold };

/** Everyone who holds up a flag at an action this frame. Their bodies pose from it on the next one. */
export const flagRaisers = new Set<PlayerId>();

export interface HeldItem {
  readonly kind: HeldKind;
  /** The item's centre and turn in the body's frame, bob and squash included. */
  readonly at: Vector3;
  readonly turn: Quaternion;
}

/** What every drawn body holds this frame, for whoever draws the item. No entry while a body is hidden. */
export const heldItems = new Map<PlayerId, HeldItem>();

interface Pose {
  readonly R: Quaternion;
  readonly L: Quaternion | null;
  readonly lean: Quaternion;
}

/** The arm bones rest at the spread baked into the mesh, so a bone turns by what is left of the aim. */
function armTurn([x, y, z]: readonly [number, number, number], s: -1 | 1): Quaternion {
  const roll = s * Math.asin(-x / Math.hypot(x, y, z));
  return new Quaternion().setFromEuler(new Euler(Math.atan2(-z, -y), 0, roll - s * REST_SPREAD));
}

function poseOf(kind: HeldKind): Pose {
  const { aim, hands, lean } = HOLDS[kind];
  return { R: armTurn(aim, -1), L: hands === 2 ? armTurn(aim, 1) : null, lean: new Quaternion().setFromEuler(new Euler(-lean, 0, 0)) };
}
const POSES: Readonly<Record<HeldKind, Pose>> = { card: poseOf('card'), plane: poseOf('plane'), ball: poseOf('ball'), flag: poseOf('flag') };
const turnOf = (kind: HeldKind) => new Quaternion().setFromEuler(new Euler(...HOLDS[kind].turn));
const TURNS: Readonly<Record<HeldKind, Quaternion>> = { card: turnOf('card'), plane: turnOf('plane'), ball: turnOf('ball'), flag: turnOf('flag') };

/** An item in the frame of a body standing still. */
export function restItem(kind: HeldKind): HeldItem {
  const { lean } = POSES[kind];
  return { kind, at: new Vector3(...HOLDS[kind].at).applyQuaternion(lean), turn: lean.clone().multiply(TURNS[kind]) };
}

export interface HoldBones {
  readonly hips: Object3D;
  readonly R: Object3D;
  readonly L: Object3D;
}

/**
 * Call `lift` before the mixer updates and `pose` after it. The mixer writes a bone only when its
 * clip moves it, so a pose left in place would be taken for the clip's and pile up.
 */
export class Holder {
  private readonly clip: readonly (readonly [Object3D, Quaternion])[];
  private kind: HeldKind | null = null;
  private weight = 0;
  private posed = false;
  /** Each bone as last posed, and as posed when the item last changed. */
  private readonly last: readonly Quaternion[];
  private readonly from: readonly Quaternion[];
  /** How far the bones have eased from `from` to the present item's pose. */
  private swap = 1;

  constructor(private readonly bones: HoldBones) {
    this.clip = [bones.hips, bones.R, bones.L].map((b) => [b, new Quaternion()] as const);
    this.last = this.clip.map(() => new Quaternion());
    this.from = this.clip.map(() => new Quaternion());
  }

  lift(): void {
    if (this.posed) for (const [bone, q] of this.clip) bone.quaternion.copy(q);
    this.posed = false;
  }

  /** Poses the bones for this frame and says where the item is, or null when nothing is held. */
  pose(holds: HeldKind | null, dt: number): HeldItem | null {
    if (holds && holds !== this.kind) {
      this.swap = this.weight > 0 ? 0 : 1;
      this.from.forEach((q, i) => q.copy(this.last[i]!));
      this.kind = holds;
    }
    this.swap = Math.min(1, this.swap + dt / REACH_SECONDS);
    this.weight = Math.min(1, Math.max(0, this.weight + ((holds ? 1 : -1) * dt) / REACH_SECONDS));
    if (!this.kind || this.weight === 0) return null;
    for (const [bone, q] of this.clip) q.copy(bone.quaternion);
    this.posed = true;
    const { hips, R, L } = this.bones;
    const to = POSES[this.kind];
    R.quaternion.slerp(to.R, this.weight);
    if (to.L) L.quaternion.slerp(to.L, this.weight);
    hips.quaternion.premultiply(new Quaternion().slerp(to.lean, this.weight));
    this.clip.forEach(([bone], i) => {
      if (this.swap < 1) bone.quaternion.slerpQuaternions(this.from[i]!, bone.quaternion.clone(), this.swap);
      this.last[i]!.copy(bone.quaternion);
    });
    if (!holds) return null;
    hips.updateMatrix();
    return { kind: holds, at: new Vector3(...HOLDS[holds].at).applyMatrix4(hips.matrix), turn: hips.quaternion.clone().multiply(TURNS[holds]) };
  }
}
