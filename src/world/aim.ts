import { Raycaster, Vector2, type Camera, type Object3D } from 'three';
import type { Vec3 } from './vec3';

export const INTERACTABLE_LAYER = 1;
export const REACH = 4;

export type InteractableKind = 'probe' | 'card' | 'tower' | 'notes' | 'flag' | 'signpost';
const KINDS: ReadonlySet<string> = new Set<InteractableKind>(['probe', 'card', 'tower', 'notes', 'flag', 'signpost']);

export interface Interactable {
  readonly kind: InteractableKind;
  readonly id: string;
}

export interface Aim extends Interactable {
  readonly distance: number;
}

export interface AimHit extends Interactable {
  readonly point: Vec3;
}

// Interactables stay on layer 0 too, so the camera still draws them.
export function markInteractable(object: Object3D, target: Interactable): void {
  object.layers.enable(INTERACTABLE_LAYER);
  object.userData = { ...object.userData, kind: target.kind, id: target.id };
}

/**
 * Tags an instanced mesh whose instances are separate interactables: instance i is ids[i].
 * Set it again whenever the instances change, so the ids never drift from the matrices.
 */
export function markInteractableInstances(mesh: Object3D, kind: InteractableKind, ids: readonly string[]): void {
  mesh.layers.enable(INTERACTABLE_LAYER);
  mesh.userData = { ...mesh.userData, kind, ids };
}

export function interactableOf(object: Object3D | null, instanceId?: number): Interactable | null {
  for (let o = object; o; o = o.parent) {
    const { kind, id, ids } = o.userData as { kind?: unknown; id?: unknown; ids?: unknown };
    if (typeof kind !== 'string' || !KINDS.has(kind)) continue;
    if (typeof id === 'string') return { kind: kind as InteractableKind, id };
    const instance = o === object && instanceId !== undefined && Array.isArray(ids) ? (ids[instanceId] as unknown) : undefined;
    if (typeof instance === 'string') return { kind: kind as InteractableKind, id: instance };
  }
  return null;
}

// Reach is measured from the player's eye, not from the camera, so the orbit view
// cannot reach further than first person does.
export function pickAim(hits: readonly AimHit[], from: Vec3, reach: number): Aim | null {
  let best: Aim | null = null;
  for (const { kind, id, point } of hits) {
    const distance = Math.hypot(point.x - from.x, point.y - from.y, point.z - from.z);
    if (distance <= reach && (!best || distance < best.distance)) best = { kind, id, distance };
  }
  return best;
}

const DISTANCE_STEP = 0.05;

export function sameAim(a: Aim | null, b: Aim | null): boolean {
  if (!a || !b) return a === b;
  return (
    a.kind === b.kind &&
    a.id === b.id &&
    Math.round(a.distance / DISTANCE_STEP) === Math.round(b.distance / DISTANCE_STEP)
  );
}

const CENTRE = new Vector2(0, 0);

export function createAimRaycaster(): Raycaster {
  const raycaster = new Raycaster();
  raycaster.layers.set(INTERACTABLE_LAYER);
  return raycaster;
}

export function castAim(raycaster: Raycaster, camera: Camera, scene: Object3D, eye: Vec3): Aim | null {
  raycaster.setFromCamera(CENTRE, camera);
  const hits: AimHit[] = [];
  for (const hit of raycaster.intersectObject(scene, true)) {
    const target = interactableOf(hit.object, hit.instanceId);
    if (target) hits.push({ ...target, point: hit.point });
  }
  return pickAim(hits, eye, REACH);
}
