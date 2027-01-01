// The tab icon: option A from art/logo/lab.html, the house-head face, drawn in
// a colour. It is brand red (public/favicon.svg is this same drawing) until the
// room admits the player, then their admitted colour until they are refused.
// One fixed silhouette for every player: only the colour changes, not the
// preset's eyes, door, trim or chimney, which do not read at 16 px.

import { useEffect } from 'react';
import type { ClientRefusal, Colour } from '../net/protocol';
import type { PlayerId } from '../retro/types';

// The board's ink (board.css --ink), so the icon matches the 2D UI.
const INK = '#1d2433';
const TRIM = '#FFF8EE';
const GLASS = '#CDEBF5';
export const BRAND_RED = '#E2543F' as const;

function mix(a: string, b: string, t: number): string {
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [rgb(a), rgb(b)];
  return '#' + x.map((v, i) => Math.round(v + (y[i]! - v) * t).toString(16).padStart(2, '0')).join('');
}

function pane(x: number): string {
  return (
    `<rect x="${x}" y="19" width="9" height="9" rx="1" fill="${GLASS}" stroke="${TRIM}" stroke-width="2"/>` +
    `<path d="M${x + 4.5} 19v9M${x} 23.5h9" stroke="${TRIM}" stroke-width="1.4"/>` +
    `<rect x="${x - 1}" y="18" width="11" height="11" rx="1.5" fill="none" stroke="${INK}" stroke-width="1.2"/>`
  );
}

/**
 * The house-head icon as an SVG document, body in `colour`. The roof and door are
 * that colour mixed toward ink: tuned for a flat 16 px icon, not the 3D
 * character's roofShade multiply, which goes muddy at this size.
 */
export function headIconSvg(colour: Colour | typeof BRAND_RED): string {
  const roof = mix(colour, INK, colour === BRAND_RED ? 0.32 : 0.42);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">` +
    `<g transform="translate(4 7) scale(1.4)" stroke-linejoin="round" stroke-linecap="round">` +
    `<rect x="27" y="3" width="6" height="11" fill="${roof}" stroke="${INK}" stroke-width="2"/>` +
    `<rect x="25.5" y="1.5" width="9" height="3.5" rx="1" fill="${TRIM}" stroke="${INK}" stroke-width="2"/>` +
    `<rect x="3" y="13" width="34" height="25" rx="4" fill="${colour}" stroke="${INK}" stroke-width="2"/>` +
    `<path d="M-1.5 16.5 L20 1.5 L41.5 16.5 Z" fill="${roof}" stroke="${INK}" stroke-width="2"/>` +
    pane(7.5) +
    pane(23.5) +
    `<circle cx="20" cy="33" r="3.6" fill="${roof}" stroke="${INK}" stroke-width="1.2"/>` +
    `</g></svg>`
  );
}

/** The colour the room admitted this player with, or null before the welcome and after any refusal. */
export function admittedColour(
  you: PlayerId | null,
  players: ReadonlyMap<PlayerId, { readonly colour: Colour }>,
  refusal: ClientRefusal | null,
): Colour | null {
  if (refusal || !you) return null;
  return players.get(you)?.colour ?? null;
}

/** Points the tab icon at the house-head in `colour`; null, unmount or a change puts the previous icon back. */
export function useFavicon(colour: Colour | null): void {
  useEffect(() => {
    if (!colour) return;
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) return;
    const before = link.href;
    link.href = 'data:image/svg+xml,' + encodeURIComponent(headIconSvg(colour));
    return () => {
      link.href = before;
    };
  }, [colour]);
}
