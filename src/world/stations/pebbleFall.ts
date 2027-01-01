// How the pebbles fall when voting closes: one at a time on every tower at once, by art/motion/fx.json
// `tallyCover.pebbles`. It follows only the tallies, which closing makes public (D5).

import fx from '../../../art/motion/fx.json';

const { startMs, fallMs, gapMs, maxSpreadMs, height } = fx.tallyCover.pebbles;

/** One gap for every tower, shrunk so that the tallest stack's last pebble still starts within maxSpreadMs. */
export const pebbleGap = (tallest: number): number => Math.min(gapMs, maxSpreadMs / Math.max(1, tallest - 1));

/** When a stack's nth pebble comes down, after the close. */
export const landsMs = (nth: number, tallest: number): number => startMs + nth * pebbleGap(tallest) + fallMs;

/** When the tallest stack's last pebble has landed, after the close. */
export const fallenMs = (tallest: number): number => landsMs(Math.max(0, tallest - 1), tallest);

/** The time since the close without the frame clock's rounding, so a pebble drawn down is always a pebble landed. */
export const wholeMs = (sinceMs: number): number => Math.round(sinceMs * 1_000) / 1_000;

/** How far above its place a stack's nth pebble is, bottom first from 0, or null before it starts to fall. */
export function pebbleLift(nth: number, tallest: number, sinceMs: number): number | null {
  const fallen = (sinceMs - startMs - nth * pebbleGap(tallest)) / fallMs;
  if (fallen < 0) return null;
  return height * (1 - Math.min(1, fallen) ** 2);
}

/** Each pebble's place in its own stack, bottom first, and the tallest stack's size. */
export function stackOrder(list: readonly { readonly theme: string }[]): { readonly nth: readonly number[]; readonly tallest: number } {
  const sizes = new Map<string, number>();
  const nth = list.map(({ theme }) => {
    const n = sizes.get(theme) ?? 0;
    sizes.set(theme, n + 1);
    return n;
  });
  return { nth, tallest: Math.max(0, ...sizes.values()) };
}
