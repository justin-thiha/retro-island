import type { Settings } from './settings';

export const CHOICES = ['auto', 'high', 'low', 'board'] as const;
/** What a device runs (D17). */
export type Choice = (typeof CHOICES)[number];

/** How far Auto has stepped down. 0 is High; 5 offers Board only. */
export type Step = 0 | 1 | 2 | 3 | 4 | 5;

export interface Recipe {
  /** The most device pixels drawn per CSS pixel, each way. */
  readonly dpr: number;
  /** Read once, when the canvas is created. */
  readonly msaa: boolean;
  readonly shadows: boolean;
  readonly ink: boolean;
  readonly smoke: boolean;
  /** Every name tag in one DOM overlay, in place of one root per player. */
  readonly oneTagOverlay: boolean;
  /** Null draws at the display's rate. */
  readonly frameHz: 30 | null;
}

const HIGH: Recipe = { dpr: 1.5, msaa: true, shadows: true, ink: true, smoke: true, oneTagOverlay: false, frameHz: null };
const LOW: Recipe = { dpr: 1, msaa: false, shadows: false, ink: false, smoke: false, oneTagOverlay: true, frameHz: 30 };

interface StepRule {
  readonly step: Step;
  readonly change: Partial<Recipe>;
  /** The step only helps in a room of at least this many. */
  readonly minPlayers: number;
  /** The step only helps on a screen with a pixel ratio above this. */
  readonly aboveDpr: number;
}

const STEPS: readonly StepRule[] = [
  { step: 1, change: { dpr: 1 }, minPlayers: 0, aboveDpr: 1 },
  { step: 2, change: { shadows: false }, minPlayers: 0, aboveDpr: 0 },
  { step: 3, change: { smoke: false, oneTagOverlay: true }, minPlayers: 7, aboveDpr: 0 },
  { step: 4, change: { ink: false }, minPlayers: 0, aboveDpr: 0 },
  { step: 5, change: {}, minPlayers: 0, aboveDpr: 0 },
];

/** Where Auto starts. A phone's island opens on Low (D24), which already gives up all that the steps before the last do. */
export const firstStep = (choice: Choice, phone: boolean): Step => (choice === 'auto' && phone ? 4 : 0);

export function recipe(choice: Exclude<Choice, 'board'>, step: Step, players: number, phone = false): Recipe {
  switch (choice) {
    case 'high':
      return HIGH;
    case 'low':
      return LOW;
    case 'auto':
      if (phone) return LOW;
      return STEPS.filter((s) => s.step <= step && players >= s.minPlayers).reduce<Recipe>((r, s) => ({ ...r, ...s.change }), HIGH);
  }
}

// Above 33.3: a browser capped at 30 fps (Safari Low Power Mode, Chrome Energy Saver) draws at that, and no step can help it.
const SLOW_MS = 34;
/** A recipe held to a rate is slow only past this many of its frames: at 30 Hz, one late frame in eight would pass 34 ms. */
const SLOW_SHARE = 1.2;
const SPELL_MS = 2000;
const HOLD_MS = 3000;

/** Auto's watch on the frame time. `now` values are milliseconds on one clock. */
export interface Monitor {
  readonly step: Step;
  readonly slowSince: number | null;
  readonly holdUntil: number;
}

export interface Device {
  readonly players: number;
  readonly deviceDpr: number;
  /** The recipe's. */
  readonly frameHz?: number | null;
}

/** Steps down once after a slow spell, then waits. It never steps up. */
export function onFrame(m: Monitor, frameMs: number, now: number, { players, deviceDpr, frameHz = null }: Device): Monitor {
  const slowMs = frameHz === null ? SLOW_MS : Math.max(SLOW_MS, (SLOW_SHARE * 1000) / frameHz);
  const next = STEPS.find((s) => s.step > m.step && players >= s.minPlayers && deviceDpr > s.aboveDpr);
  if (!next || now < m.holdUntil || frameMs <= slowMs) return m.slowSince === null ? m : { ...m, slowSince: null };
  if (m.slowSince === null) return { ...m, slowSince: now };
  if (now - m.slowSince < SPELL_MS) return m;
  return { step: next.step, slowSince: null, holdUntil: now + HOLD_MS };
}

/**
 * When the frame after `due` is due, or null while `due` is still ahead. Counting from the last due
 * time rather than from now is what averages `hz` on a screen whose rate it does not divide.
 */
export function nextDue(due: number, now: number, hz: number): number | null {
  // A display's frames land a fraction early or late.
  if (now < due - 1) return null;
  const period = 1000 / hz;
  return now - due > period ? now + period : due + period;
}

export function parseChoice(raw: unknown): Choice | null {
  return CHOICES.find((c) => c === raw) ?? null;
}

/**
 * What this load runs: the link's choice, then a stored choice other than Auto. On a phone Auto is Board only until the
 * player asks for the island, and again once it has run too slowly. Elsewhere it is Low where it ran out of steps last time.
 */
export function startAs(stored: Pick<Settings, 'quality' | 'fell' | 'islandOnPhone'>, link: Choice | null, phone: boolean): Choice {
  if (link !== null) return link;
  if (stored.quality !== 'auto') return stored.quality;
  if (phone) return stored.islandOnPhone ? 'auto' : 'board';
  return stored.fell ? 'low' : 'auto';
}

/** Single levers for the perf harness, laid over any recipe: `?dpr=1&aa=0&shadow=0&ink=0&smoke=0&tags=0&hz=0`. */
export function perfOverrides(search: string): Partial<Recipe> {
  const q = new URLSearchParams(search);
  const off = (key: string) => q.get(key) === '0';
  const dpr = Number(q.get('dpr'));
  return {
    ...(Number.isFinite(dpr) && dpr > 0 && { dpr }),
    ...(off('aa') && { msaa: false }),
    ...(off('shadow') && { shadows: false }),
    ...(off('ink') && { ink: false }),
    ...(off('smoke') && { smoke: false }),
    ...(off('tags') && { oneTagOverlay: true }),
    ...(off('hz') && { frameHz: null }),
  };
}
