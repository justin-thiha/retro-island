// What an aim names, free of three so the store and the overlays can hold one without the world.

export type InteractableKind = 'probe' | 'card' | 'ball' | 'plane' | 'tower' | 'notes' | 'flag' | 'signpost';

export interface Interactable {
  readonly kind: InteractableKind;
  readonly id: string;
}

export interface Aim extends Interactable {
  readonly distance: number;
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
