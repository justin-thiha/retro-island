import { beforeEach, expect, test, vi } from 'vitest';
import fx from '../../../art/motion/fx.json';
import type { ThemeId } from '../../retro/types';

vi.stubGlobal('window', {});
const { useClientStore } = await import('../../app/clientStore');
const { pebbleLands, strike } = await import('./impact');
const { chips, puffs, rings, sparks, stars } = await import('./Particles');

const HERE = { x: 1, z: 2, ground: 3 };
const pools = { puffs, chips, sparks, stars, rings };
const flown = () => Object.fromEntries(Object.entries(pools).map(([name, p]) => [name, p.live]));
const { gapMs } = fx.tallyCover.pebbles;

beforeEach(() => {
  for (const p of Object.values(pools)) p.clear();
  useClientStore.setState({ choice: 'high' });
});

test('a landing flies each of its layers from its own pool', () => {
  expect(strike('impactPlayer', HERE)).toBe(true);
  expect(flown()).toEqual({ puffs: 12, chips: 0, sparks: 6, stars: 5, rings: 1 });
});

test('Low shows none', () => {
  useClientStore.setState({ choice: 'low' });
  expect(strike('impactPlayer', HERE)).toBe(false);
  expect(Object.values(flown()).every((n) => n === 0)).toBe(true);
});

test('pebbles landing a gap apart each show, faster ones only once a gap, and each tower counts its own', () => {
  const landings = (theme: string, gap: number, n: number) => {
    let shown = 0;
    for (let k = 0; k < n; k++) {
      puffs.clear();
      pebbleLands(theme as ThemeId, HERE, 1234.567 + k * gap);
      if (puffs.live > 0) shown++;
    }
    return shown;
  };
  expect(landings('a', gapMs, 7)).toBe(7);
  expect(landings('b', gapMs / 2, 7)).toBe(4);
});
