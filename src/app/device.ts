import { useSyncExternalStore } from 'react';

export interface DeviceSignals {
  /** The main pointer is a finger. */
  readonly coarsePrimary: boolean;
  /** Some pointer is a mouse, trackpad or pen. */
  readonly anyFine: boolean;
  /** The screen's shorter side, in CSS px. */
  readonly shortSide: number;
}

/** A touch laptop can report a coarse main pointer, and its trackpad is what tells it from a phone. */
export function isPhone({ coarsePrimary, anyFine, shortSide }: DeviceSignals): boolean {
  return coarsePrimary && !anyFine && shortSide < 600;
}

/** Read when the app mounts, never at import: a host page may import the app before it has laid out. */
export function readSignals(): DeviceSignals {
  return {
    coarsePrimary: matchMedia('(pointer: coarse)').matches,
    anyFine: matchMedia('(any-pointer: fine)').matches,
    shortSide: Math.min(screen.width, screen.height),
  };
}

const coarse = globalThis.matchMedia?.('(pointer: coarse)');
const onCoarse = (changed: () => void) => {
  coarse?.addEventListener('change', changed);
  return () => coarse?.removeEventListener('change', changed);
};

/** The main pointer is a finger, so a control needs its key spelled out as a button. */
export const useCoarsePointer = () => useSyncExternalStore(onCoarse, () => coarse?.matches ?? false);
