import { useSyncExternalStore } from 'react';
import { useClientStore } from './clientStore';
import type { Choice, Step } from './quality';

/** How much of an effect runs. art/motion/fx.json `tiers` says what each one keeps. */
export type FxTier = 'high' | 'medium' | 'low';

export function fxTier({ choice, step }: { readonly choice: Choice; readonly step: Step }): FxTier {
  switch (choice) {
    case 'high':
      return 'high';
    case 'low':
    case 'board':
      return 'low';
    case 'auto':
      // Step 4 is Low's look without its frame cap.
      return step === 0 ? 'high' : step < 4 ? 'medium' : 'low';
  }
}

/** The share of an effect's particles that fly. */
export function particleScale(tier: FxTier, reduced: boolean): number {
  if (reduced) return 0;
  return { high: 1, medium: 0.5, low: 0 }[tier];
}

/** Whether a full-screen cover plays or gives way to a fade. */
export function coverMode(tier: FxTier, reduced: boolean): 'cover' | 'fade' {
  return tier === 'low' || reduced ? 'fade' : 'cover';
}

// One list for the page's life, read once and then told of changes. Some callers ask every frame, and
// reading `matches` that often can take the change before the browser announces it, so no listener hears.
const system = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
let systemAsks = system?.matches ?? false;
system?.addEventListener('change', () => (systemAsks = system.matches));
const systemReduced = () => systemAsks;
const onSystem = (changed: () => void) => {
  system?.addEventListener('change', changed);
  return () => system?.removeEventListener('change', changed);
};

/** Whether the system or this player's setting asks for reduced motion, read when an animation is about to start. */
export function reducedMotion(): boolean {
  return systemReduced() || useClientStore.getState().settings.reduceMotion;
}

export const useSystemReducedMotion = () => useSyncExternalStore(onSystem, systemReduced);

/** What motion may run right now. */
export function useMotionGate(): { tier: FxTier; reduced: boolean } {
  const tier = useClientStore(fxTier);
  const chosen = useClientStore((s) => s.settings.reduceMotion);
  return { tier, reduced: useSystemReducedMotion() || chosen };
}

/** Keeps `data-reduced-motion` on the element while motion is reduced, for the stylesheets. Returns the undo. */
export function markReducedMotion(element: HTMLElement): () => void {
  const mark = () => element.toggleAttribute('data-reduced-motion', reducedMotion());
  mark();
  const offStore = useClientStore.subscribe(mark);
  const offSystem = onSystem(mark);
  return () => {
    offStore();
    offSystem();
    element.removeAttribute('data-reduced-motion');
  };
}
