// The crystal's pure half: where its cube sits, where a card's cube lives when it is
// not on the crystal, how a cube flies between the two, and what text the projection
// can draw. No React or three.js, so it unit-tests in node.

import type { PlayerView } from '../../retro/project';
import type { ColumnId } from '../../retro/formats';
import type { CardId } from '../../retro/types';
import { PROJECTION_GLYPHS } from './glyphs';
import { gatherBlocks, towers, type HeightAt, type Point } from './layout';
import { CRYSTAL } from './station';

/** The plinth meets the ground on this radius, on this many sides. */
export const PLINTH_RADIUS = 1.7;
export const PLINTH_SIDES = 10;
/** The plinth's flat top stands this far above the ground at the crystal's centre. */
const PLINTH_RISE = 0.45;
/** Its foot sinks this far into the ground at every side, so the slope never shows a gap. */
export const PLINTH_SINK = 0.35;
/** Height of the socket cube's centre above the plinth's top. */
export const SOCKET_HEIGHT = 3.1;
/** The card's centre hangs at least this far above the ground under the viewer: just over a standing head. */
export const PROJECTION_HEIGHT = 2.4;
/** The card hangs this far behind the crystal from each viewer, like a screen behind a projector. */
export const PROJECTION_BEHIND = 5;
export const CARD_SIZE = { w: 8.8, h: 4.8 } as const;
export const FLIGHT_MS = 800;
const ARC = 4;

export interface Plinth {
  /** World height of the flat top the crystal stands on. */
  readonly top: number;
  /** The foot's corners in world space, each sunk below the ground beneath it. */
  readonly foot: readonly Point[];
}

/** The plinth fitted to the ground: its foot follows the slope, its top is level just above the ground at its centre. */
export function plinth(heightAt: HeightAt): Plinth {
  const { x, z } = CRYSTAL.position;
  const foot = Array.from({ length: PLINTH_SIDES }, (_, k) => {
    const a = (k / PLINTH_SIDES) * Math.PI * 2;
    const px = x + Math.cos(a) * PLINTH_RADIUS;
    const pz = z + Math.sin(a) * PLINTH_RADIUS;
    return { x: px, y: heightAt(px, pz) - PLINTH_SINK, z: pz };
  });
  // Level with the ground at the centre: uphill the collar runs into the slope, downhill it
  // stands a step proud, so it never walls off the view of the crystal from below.
  const top = heightAt(x, z) + PLINTH_RISE;
  return { top, foot };
}

export function socketPoint(heightAt: HeightAt): Point {
  const { x, z } = CRYSTAL.position;
  return { x, y: plinth(heightAt).top + SOCKET_HEIGHT, z };
}

/**
 * Where the projected card's centre hangs for a viewer at `eye`: behind the crystal on the
 * line from the viewer, or swung up to 75 degrees to either side where the slope behind
 * would otherwise lift it overhead, at the lowest height that is about a head above the
 * viewer's ground and keeps the whole card above the ground under it.
 */
export function projectionCentre(heightAt: HeightAt, eye: { x: number; z: number }): Point {
  const { x, z } = CRYSTAL.position;
  const back = Math.hypot(x - eye.x, z - eye.z) > 1e-3 ? Math.atan2(z - eye.z, x - eye.x) : Math.PI / 2;
  const head = heightAt(eye.x, eye.z) + PROJECTION_HEIGHT;
  let best: Point | null = null;
  for (const turn of SWING) {
    const a = back + turn;
    const px = x + Math.cos(a) * PROJECTION_BEHIND;
    const pz = z + Math.sin(a) * PROJECTION_BEHIND;
    const y = Math.max(head, heightAt(px, pz) + CARD_SIZE.h / 2 + 0.3);
    if (!best || y < best.y - 0.05) best = { x: px, y, z: pz };
  }
  return best!;
}

/** Straight behind first, so a level crystal always hangs its card straight behind. */
const SWING = [0, ...[15, 30, 45, 60, 75].flatMap((d) => [(d * Math.PI) / 180, (-d * Math.PI) / 180])];

/** Where `card`'s cube stands when it is home, from the full view's layout. */
export function cardHome(view: PlayerView, heightAt: HeightAt, card: CardId): Point | null {
  const all = [...towers(view, heightAt).flatMap((t) => t.cards), ...gatherBlocks(view, heightAt).revealed];
  const block = all.find((b) => b.card === card);
  return block ? { x: block.x, y: block.y, z: block.z } : null;
}

export interface Flight {
  readonly card: CardId;
  readonly column: ColumnId;
  readonly from: Point;
  readonly to: Point;
  readonly startedAt: number;
}

/**
 * The flights a change of projected card starts: the old card back home, the new one up
 * to the socket. A card with no home (deleted) does not fly.
 */
export function flightsFor(
  view: PlayerView,
  heightAt: HeightAt,
  was: CardId | null,
  now: number,
): Flight[] {
  const socket = socketPoint(heightAt);
  const fly = (card: CardId | null, up: boolean): Flight[] => {
    const c = card === null ? undefined : view.cards.find((x) => x.id === card);
    const home = c ? cardHome(view, heightAt, c.id) : null;
    if (!c || !home) return [];
    return [{ card: c.id, column: c.column, from: up ? home : socket, to: up ? socket : home, startedAt: now }];
  };
  return [...fly(was, false), ...fly(view.crystal, true)];
}

/** Position along an eased arc from `from` to `to`; t is clamped to [0, 1]. */
export function flightPoint(f: Pick<Flight, 'from' | 'to'>, t: number): Point {
  const u = Math.min(1, Math.max(0, t));
  const e = u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
  const lerp = (a: number, b: number) => a + (b - a) * e;
  return { x: lerp(f.from.x, f.to.x), y: lerp(f.from.y, f.to.y) + ARC * 4 * e * (1 - e), z: lerp(f.from.z, f.to.z) };
}

/** Cards whose cube is not at home: the projected one and any still in flight. */
export function awayCards(crystal: CardId | null, flights: readonly Flight[]): ReadonlySet<CardId> {
  const away = new Set(flights.map((f) => f.card));
  if (crystal !== null) away.add(crystal);
  return away;
}

function drawable(code: number): boolean {
  return PROJECTION_GLYPHS.some(([a, b]) => code >= a && code <= b);
}

/**
 * Text with every character the projection font lacks removed. troika would fetch a
 * fallback font from a CDN for those, and the app makes no request off its own origin.
 * The board still shows the full text.
 */
export function projectable(text: string): string {
  return [...text]
    .map((ch) => (ch === '\n' || drawable(ch.codePointAt(0)!) ? ch : ''))
    .join('')
    .replace(/ {2,}/g, ' ')
    .trim();
}
