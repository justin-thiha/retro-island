// The room's extras (D18): one set the facilitator switches in setup and mid-retro.
// Shared by the client and both hosts. Each value is a boolean and nothing else.

export const EXTRAS = ['emotes', 'raiseHand', 'throwables', 'celebrations', 'grab', 'throwPlayers'] as const;
export type Extra = (typeof EXTRAS)[number];
export type Extras = Readonly<Record<Extra, boolean>>;

export const DEFAULT_EXTRAS: Extras = {
  emotes: true,
  raiseHand: true,
  throwables: true,
  celebrations: true,
  grab: true,
  throwPlayers: false,
};

const isExtra = (key: string): key is Extra => (EXTRAS as readonly string[]).includes(key);

/** A patch of known extras with boolean values, at least one, and nothing else; null otherwise. */
export function parseExtrasPatch(v: unknown): Partial<Extras> | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const entries = Object.entries(v);
  if (entries.length === 0 || !entries.every(([k, on]) => isExtra(k) && typeof on === 'boolean')) return null;
  return Object.fromEntries(entries) as Partial<Extras>;
}

/** Every extra as a boolean. Keys this build does not know (a newer server's) are ignored. */
export function parseExtras(v: unknown): Extras | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const f = v as Record<string, unknown>;
  if (!EXTRAS.every((k) => typeof f[k] === 'boolean')) return null;
  return Object.fromEntries(EXTRAS.map((k) => [k, f[k]])) as Extras;
}

export const sameExtras = (a: Extras | null, b: Extras | null): boolean =>
  a === b || (a !== null && b !== null && EXTRAS.every((k) => a[k] === b[k]));

/** Only the extras that differ from DEFAULT_EXTRAS: what a room record stores. */
export function extrasDiff(extras: Extras): Partial<Extras> {
  return Object.fromEntries(EXTRAS.filter((k) => extras[k] !== DEFAULT_EXTRAS[k]).map((k) => [k, extras[k]]));
}
