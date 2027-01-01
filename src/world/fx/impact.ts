import fx from '../../../art/motion/fx.json';
import { useClientStore } from '../../app/clientStore';
import { fxTier, reducedMotion } from '../../app/motion';
import type { ThemeId } from '../../retro/types';
import { clockMs } from '../motion/playing';
import { burst, layerShare, type Layer, type Source } from './burst';
import { chips, puffs, rings, sparks, stars } from './Particles';
import type { Pool } from './pool';

export type ImpactName = Extract<keyof typeof fx.effects, `impact${string}`>;

const POOLS: Readonly<Record<string, Pool>> = { puff: puffs, chip: chips, spark: sparks, star: stars, ring: rings };

declare global {
  interface Window {
    /** Dev only: every impact this page has shown, `at` on GSAP's clock in ms. */
    __impacts?: { effect: ImpactName; at: number; x: number; y: number; z: number }[];
  }
}

/** Shows something landing. False where this player's settings show no particles. */
export function strike(effect: ImpactName, place: Source): boolean {
  const tier = fxTier(useClientStore.getState());
  if (tier === 'low' || reducedMotion()) return false;
  const { freezeMs, layers } = fx.effects[effect];
  // The particles leave once a frozen body lets go.
  Object.values<Layer>(layers).forEach((layer, nth) => burst(POOLS[layer.shape]!, layer, [place], layerShare(layer, tier, false), { nth, delayMs: freezeMs }));
  if (import.meta.env.DEV) (window.__impacts ??= []).push({ effect, at: clockMs(), x: place.x, y: place.ground, z: place.z });
  return true;
}

const { gapMs } = fx.tallyCover.pebbles;
/** The times are sums of fractions, so a gap of exactly `gapMs` can come out a hair under. */
const HAIR = 0.01;
const struckAt = new Map<ThemeId, number>();

/**
 * A pebble coming down on a theme's tower, `place` being its foot and `at` when, on GSAP's clock. At most one shows
 * every `gapMs` on each tower, so a big tally cannot fill the pool.
 */
export function pebbleLands(theme: ThemeId, place: Source, at: number = clockMs()): void {
  if (at - (struckAt.get(theme) ?? -Infinity) < gapMs - HAIR) return;
  if (strike('impactPebble', place)) struckAt.set(theme, at);
}
