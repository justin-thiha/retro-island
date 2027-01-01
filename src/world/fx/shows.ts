// What each beat plays in the world, to art/motion/fx.json (T71).

import fx from '../../../art/motion/fx.json';
import type { FxTier } from '../../app/motion';
import type { PlayerView } from '../../retro/project';
import type { Beat } from '../celebrations';
import type { Ground } from '../ground/ground';
import { STOPS } from '../ground/stops';
import { placePrintout } from '../printout';
import { COVER, monoliths } from '../stations/layout';
import { burst, layerShare, roleColour, type Layer, type Source } from './burst';
import { flakes, flashes, glows, puffs, sparks } from './Particles';

const { confetti, campfireSparks, tallyBreak, fireworks } = fx.effects;
const RISER = { role: 'card', size: 0.16 };

const share = (layer: Layer, tier: FxTier) => layerShare(layer, tier, false);

/**
 * The shells' spots, turned to the printed sheet and set out from it, so they burst behind it and beside it and
 * never between a reader and the notes.
 */
export function shellSources(ground: Pick<Ground, 'heightAt' | 'trail'>): (Source & { readonly from: { readonly x: number; readonly z: number } })[] {
  const { x, z, yaw } = placePrintout(ground);
  const level = ground.heightAt(STOPS.summit.x, STOPS.summit.z);
  const at = (across: number, out: number) => ({ x: x + across * Math.cos(yaw) + out * Math.sin(yaw), z: z - across * Math.sin(yaw) + out * Math.cos(yaw) });
  const { count, gapMs, riseMs, spots } = fireworks.shells;
  return Array.from({ length: count }, (_, k) => {
    const [across, lift, out] = spots[k % spots.length] as [number, number, number];
    // A shell starts at 0.7 of its spot across and climbs the rest (particleRules.shells).
    return { ...at(across, out), ground: level, lift, delayMs: k * gapMs + riseMs, from: at(across * 0.7, out) };
  });
}

function shells(ground: Ground, tier: FxTier): void {
  const rise = fireworks.shells.riseMs / 1000;
  const sources = shellSources(ground);
  sparks.spawn(sources.length, (p, k) => {
    const s = sources[k]!;
    p.position.set(s.from.x, s.ground, s.from.z);
    // Thrown so that it slows to a stop at its spot.
    p.velocity.set((s.x - s.from.x) / rise, (2 * s.lift!) / rise, (s.z - s.from.z) / rise);
    p.gravity = (2 * s.lift!) / rise ** 2;
    p.life = rise;
    p.delay = s.delayMs! / 1000 - rise;
    p.size = RISER.size;
    p.dissolve = 'hold';
    p.colour.copy(roleColour(RISER.role));
  });
  const { bursts, flash } = fireworks.layers;
  burst(sparks, bursts, sources, share(bursts, tier), { colourPerSource: true });
  burst(flashes, flash, sources, share(flash, tier), { nth: 1, colourPerSource: true });
}

const SHOWS: Readonly<Record<Beat, (view: PlayerView, ground: Ground, tier: FxTier) => void>> = {
  reveal({ format }, ground, tier) {
    const layer = confetti.layers.flakes;
    // The layer's own height is the lab's monoliths'; these leave from the top of each real one.
    const tops = monoliths(format).map((m): Source => ({ x: m.x, z: m.z, ground: ground.heightAt(m.x, m.z), lift: m.height - layer.emit.y }));
    burst(flakes, layer, tops, share(layer, tier));
  },
  moods(_, ground, tier) {
    const { x, z } = STOPS.fire;
    const fire = [{ x, z, ground: ground.heightAt(x, z) }];
    const { sparks: flying, cores } = campfireSparks.layers;
    burst(sparks, flying, fire, share(flying, tier));
    burst(glows, cores, fire, share(cores, tier), { nth: 1 });
  },
  votes(_, ground, tier) {
    const { dust } = tallyBreak.layers;
    burst(puffs, dust, [{ ...COVER, ground: ground.heightAt(COVER.x, COVER.z) }], share(dust, tier), { delayMs: tallyBreak.freezeMs });
  },
  finish: (_, ground, tier) => shells(ground, tier),
};

export const playShow = (beat: Beat, view: PlayerView, ground: Ground, tier: FxTier): void => SHOWS[beat](view, ground, tier);
