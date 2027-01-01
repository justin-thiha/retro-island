import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CHOICES, type Step } from './quality';

/** The system's setting, as a media query list whose answer can change under an open page. */
const system = Object.assign(new EventTarget(), {
  matches: false,
  ask(matches: boolean) {
    system.matches = matches;
    system.dispatchEvent(new Event('change'));
  },
});

let motion: typeof import('./motion');
let store: typeof import('./clientStore').useClientStore;

beforeEach(async () => {
  system.matches = false;
  vi.stubGlobal('matchMedia', () => system);
  vi.resetModules();
  motion = await import('./motion');
  store = (await import('./clientStore')).useClientStore;
});

afterEach(() => vi.unstubAllGlobals());

const setReduceMotion = (reduceMotion: boolean) => store.setState((s) => ({ settings: { ...s.settings, reduceMotion } }));

test('High runs everything, Auto drops to Medium with its first step and to Low once the ink goes, and Low and Board only run the least', () => {
  const steps: Step[] = [0, 1, 2, 3, 4, 5];
  const tiers = Object.fromEntries(CHOICES.map((choice) => [choice, steps.map((step) => motion.fxTier({ choice, step }))]));
  expect(tiers).toEqual({
    auto: ['high', 'medium', 'medium', 'medium', 'low', 'low'],
    high: Array(6).fill('high'),
    low: Array(6).fill('low'),
    board: Array(6).fill('low'),
  });
});

test('Medium flies half the particles, and Low or reduced motion none', () => {
  const tiers = ['high', 'medium', 'low'] as const;
  expect(tiers.map((t) => motion.particleScale(t, false))).toEqual([1, 0.5, 0]);
  expect(tiers.map((t) => motion.particleScale(t, true))).toEqual([0, 0, 0]);
});

test('covers play on High and Medium, and fade on Low or under reduced motion', () => {
  const tiers = ['high', 'medium', 'low'] as const;
  expect(tiers.map((t) => motion.coverMode(t, false))).toEqual(['cover', 'cover', 'fade']);
  expect(tiers.map((t) => motion.coverMode(t, true))).toEqual(['fade', 'fade', 'fade']);
});

test('motion is reduced when the system or the setting asks', () => {
  const asked = [];
  for (const [os, setting] of [[false, false], [true, false], [false, true], [true, true]] as const) {
    system.ask(os);
    setReduceMotion(setting);
    asked.push(motion.reducedMotion());
  }
  expect(asked).toEqual([false, true, true, true]);
});

test('the mark follows the system and the setting until it is taken off', () => {
  const attributes = new Set<string>();
  const element = {
    toggleAttribute: (name: string, on: boolean) => void (on ? attributes.add(name) : attributes.delete(name)),
    removeAttribute: (name: string) => void attributes.delete(name),
  } as unknown as HTMLElement;
  const marked = () => attributes.has('data-reduced-motion');

  setReduceMotion(true);
  const unmark = motion.markReducedMotion(element);
  expect(marked()).toBe(true);
  setReduceMotion(false);
  expect(marked()).toBe(false);
  system.ask(true);
  expect(marked()).toBe(true);
  unmark();
  expect(marked()).toBe(false);
  setReduceMotion(true);
  system.ask(true);
  expect(marked()).toBe(false);
});

test('asking every frame leaves the media query list alone, so its change is still announced', async () => {
  const read = vi.fn(() => false);
  vi.stubGlobal('matchMedia', () => Object.defineProperty(new EventTarget(), 'matches', { get: read }));
  vi.resetModules();
  const { reducedMotion } = await import('./motion');
  const reads = read.mock.calls.length;
  for (let frame = 0; frame < 60; frame++) reducedMotion();
  expect(read).toHaveBeenCalledTimes(reads);
});
