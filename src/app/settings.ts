import { parseChoice, type Choice } from './quality';

export interface Settings {
  /** First person. */
  readonly fov: number;
  /** The third-person orbit view. */
  readonly orbitFov: number;
  readonly sensitivity: number;
  /** The retro's sounds play on this device (T96). */
  readonly sound: boolean;
  /** Asks for reduced motion here, on top of the system's own setting (motion.ts). */
  readonly reduceMotion: boolean;
  /** What this device runs (D17). */
  readonly quality: Choice;
  /** Auto ran out of steps here, so the next load starts as Low. */
  readonly fell: boolean;
  /** Auto was picked here by hand, so on a phone it runs the island in place of Board only (T114). */
  readonly islandOnPhone: boolean;
}

export const FOV_RANGE = { min: 60, max: 100 } as const;
export const ORBIT_FOV_RANGE = { min: 40, max: 90 } as const;
export const SENSITIVITY_RANGE = { min: 0.2, max: 3 } as const;
export const DEFAULT_SETTINGS: Settings = { fov: 75, orbitFov: 55, sensitivity: 1, sound: true, reduceMotion: false, quality: 'auto', fell: false, islandOnPhone: false };
export const SETTINGS_KEY = 'retro-island.settings';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

function clampField(value: unknown, range: { min: number; max: number }, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(range.max, Math.max(range.min, value));
}

export function clampSettings(raw: unknown): Settings {
  const r = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  return {
    fov: clampField(r.fov, FOV_RANGE, DEFAULT_SETTINGS.fov),
    // Settings stored before the orbit had its own field of view carry none, so the orbit takes the default.
    orbitFov: clampField(r.orbitFov, ORBIT_FOV_RANGE, DEFAULT_SETTINGS.orbitFov),
    sensitivity: clampField(r.sensitivity, SENSITIVITY_RANGE, DEFAULT_SETTINGS.sensitivity),
    sound: typeof r.sound === 'boolean' ? r.sound : DEFAULT_SETTINGS.sound,
    reduceMotion: r.reduceMotion === true,
    quality: parseChoice(r.quality) ?? DEFAULT_SETTINGS.quality,
    fell: r.fell === true,
    islandOnPhone: r.islandOnPhone === true,
  };
}

export function loadSettings(store: () => Store): Settings {
  try {
    const stored = store().getItem(SETTINGS_KEY);
    return stored === null ? DEFAULT_SETTINGS : clampSettings(JSON.parse(stored));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(store: () => Store, settings: Settings): void {
  try {
    store().setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Blocked storage only means the settings reset next visit.
  }
}
