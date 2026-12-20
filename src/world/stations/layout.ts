// Where the world puts each piece of the view. Pure placement, no React or three.js:
// components feed these straight into instanced meshes, and the tests pin the counts.

import type { PlayerView } from '../../retro/project';
import { COLUMNS, PHASES, type ActionId, type Author, type CardId, type Column, type DraftId, type ThemeId, type Topic } from '../../retro/types';
import { PHASE_STOP, STOPS, type StopId } from '../ground/stops';

export type HeightAt = (x: number, z: number) => number;

export interface Point {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface Block extends Point {
  readonly column: Column;
  readonly yaw: number;
}

export interface CardBlock extends Block {
  readonly card: CardId;
  /** The card's PublicCard.author: present only once the facilitator has revealed authors. */
  readonly author?: Author;
}

/** One of the viewer's own unrevealed cards: face down like the rest, but the viewer may aim at it. */
export interface DraftBlock extends Block {
  readonly draft: DraftId;
}

export const BLOCK_SIZE = 1.15;
const BLOCK_STEP = 1.17;

// The meadow is laid out in its own frame, turned to face the trail (reference `mw`).
const MEADOW_YAW = -0.87;
const ROW = 4;
const ROW_SPACING = 1.6;

function meadowPoint(lx: number, lz: number): { readonly x: number; readonly z: number } {
  const { x, z } = STOPS.meadow;
  const c = Math.cos(MEADOW_YAW);
  const s = Math.sin(MEADOW_YAW);
  return { x: x + lx * c + lz * s, z: z - lx * s + lz * c };
}

export interface Monolith {
  readonly column: Column;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly height: number;
}

const MONOLITH_LOCAL: Readonly<Record<Column, readonly [number, number, number]>> = {
  well: [-10.5, -4.5, 16],
  improve: [0, -7.5, 18],
  ask: [10.5, -4.5, 15],
};

export const MONOLITHS: readonly Monolith[] = COLUMNS.map((column, i) => {
  const [lx, lz, height] = MONOLITH_LOCAL[column];
  return { column, ...meadowPoint(lx, lz), yaw: MEADOW_YAW + (i - 1) * -0.25, height };
});

/** The k-th block in front of a column's monolith, rows of four walking toward the trail. */
function gatherSpot(column: Column, k: number, heightAt: HeightAt): Block {
  const [lx, lz] = MONOLITH_LOCAL[column];
  const { x, z } = meadowPoint(lx + ((k % ROW) - (ROW - 1) / 2) * ROW_SPACING, lz + 3.4 + Math.floor(k / ROW) * ROW_SPACING);
  return { column, x, y: heightAt(x, z) + BLOCK_SIZE / 2, z, yaw: MEADOW_YAW };
}

/**
 * Per column: loose revealed cards, then the viewer's own drafts, then other players'
 * pending counts. Own revealed cards already arrive in view.cards. Other players' blocks
 * carry no ID (D5); only the viewer's own drafts are named, for the hover preview.
 */
export function gatherBlocks(
  view: PlayerView,
  heightAt: HeightAt,
): { readonly faceDown: Block[]; readonly drafts: DraftBlock[]; readonly revealed: CardBlock[] } {
  const faceDown: Block[] = [];
  const drafts: DraftBlock[] = [];
  const revealed: CardBlock[] = [];
  for (const column of COLUMNS) {
    let k = 0;
    for (const c of view.cards) if (c.column === column && c.theme === null) revealed.push({ ...gatherSpot(column, k++, heightAt), card: c.id, author: c.author });
    for (const m of view.myCards) if (m.column === column && m.ref.kind === 'draft') drafts.push({ ...gatherSpot(column, k++, heightAt), draft: m.ref.id });
    for (let n = 0; n < view.pending[column]; n++) faceDown.push(gatherSpot(column, k++, heightAt));
  }
  return { faceDown, drafts, revealed };
}

export interface Plate extends Point {
  readonly card: CardId;
  readonly yaw: number;
}

/** Every plate that shares one author's initials and colour, so they share one texture. */
export interface PlateGroup {
  readonly key: string;
  readonly author: Author;
  readonly plates: readonly Plate[];
}

// Just proud of the face, so the plate never z-fights the cube.
const PLATE_OFFSET = BLOCK_SIZE / 2 + 0.01;

/**
 * A plate on the local +z face of each attributed cube, which at the meadow is the face
 * turned to the trail. Cubes without an author get none, so before the latch this is empty.
 */
export function authorPlates(blocks: readonly CardBlock[]): PlateGroup[] {
  const groups = new Map<string, { author: Author; plates: Plate[] }>();
  for (const b of blocks) {
    if (!b.author) continue;
    const key = `${b.author.initials}|${b.author.colour}`;
    const group = groups.get(key) ?? { author: b.author, plates: [] };
    group.plates.push({ card: b.card, x: b.x + Math.sin(b.yaw) * PLATE_OFFSET, y: b.y, z: b.z + Math.cos(b.yaw) * PLATE_OFFSET, yaw: b.yaw });
    groups.set(key, group);
  }
  return [...groups].map(([key, g]) => ({ key, ...g }));
}

export interface Tower {
  readonly theme: ThemeId;
  readonly name: string;
  readonly base: Point;
  readonly cards: readonly CardBlock[];
  /** Height of the stack's top face. */
  readonly top: number;
}

export const PAD_RADIUS = 1.6;
// Reference padOff, repeated in rows behind the first so any number of themes fits.
const PAD_ROW: readonly (readonly [number, number])[] = [
  [-6, 1.5],
  [-2, -2.5],
  [2, 1.5],
  [6, -2.5],
];
const PAD_ROW_DEPTH = 5;

/** Towers stand at the stacking ground until voting, then at the ridge. */
function towerStop(view: Pick<PlayerView, 'phase'>): StopId {
  return PHASES.indexOf(view.phase) >= PHASES.indexOf('vote') ? 'ridge' : 'stack';
}

function padOffset(i: number): { readonly x: number; readonly z: number } {
  const [x, z] = PAD_ROW[i % PAD_ROW.length]!;
  return { x, z: z - Math.floor(i / PAD_ROW.length) * PAD_ROW_DEPTH };
}

export function towers(view: Pick<PlayerView, 'phase' | 'themes' | 'cards'>, heightAt: HeightAt): Tower[] {
  const stop = STOPS[towerStop(view)];
  return view.themes.map((theme, i) => {
    const off = padOffset(i);
    const x = stop.x + off.x;
    const z = stop.z + off.z;
    const y = heightAt(x, z);
    const cards = view.cards
      .filter((c) => c.theme === theme.id)
      .map((c, k): CardBlock => ({ column: c.column, card: c.id, author: c.author, x, y: y + 0.2 + BLOCK_SIZE / 2 + k * BLOCK_STEP, z, yaw: k * 0.35 }));
    return { theme: theme.id, name: theme.name, base: { x, y, z }, cards, top: y + 0.2 + cards.length * BLOCK_STEP };
  });
}

export interface Pebble extends Point {
  readonly theme: ThemeId;
}

/**
 * While voting is open the viewer sees only their own pebbles. Once it closes, every
 * tower carries its full tally; the kind tells the renderer to drop them all at once.
 */
export function pebbles(view: PlayerView, built: readonly Tower[]): { readonly kind: 'open' | 'closed'; readonly list: Pebble[] } {
  const votes = view.votes;
  const count = (theme: ThemeId): number =>
    votes.kind === 'closed' ? (votes.tallies[theme] ?? 0) : votes.mine.filter((t) => t === theme).length;
  const list = built.flatMap((t) =>
    Array.from({ length: count(t.theme) }, (_, k): Pebble => ({
      theme: t.theme,
      x: t.base.x + Math.cos(k * 2.1) * 0.35,
      y: t.top + 0.3 + Math.floor(k / 3) * 0.3,
      z: t.base.z + Math.sin(k * 2.1) * 0.35,
    })),
  );
  return { kind: votes.kind, list };
}

export interface Brazier extends Point {
  readonly theme: ThemeId;
  readonly fraction: number;
}

export function burnFraction(topic: Topic, now: number): number {
  return Math.min(1, Math.max(0, (topic.endsAt - now) / topic.durationMs));
}

export function brazier(view: PlayerView, built: readonly Tower[], now: number): Brazier | null {
  const topic = view.topic;
  const tower = topic && built.find((t) => t.theme === topic.theme);
  if (!topic || !tower) return null;
  return { theme: topic.theme, x: tower.base.x, y: tower.base.y, z: tower.base.z + PAD_RADIUS + 1, fraction: burnFraction(topic, now) };
}

export interface Flag extends Point {
  readonly action: ActionId;
  readonly yaw: number;
}

const FLAGS_PER_RING = 8;

/** One flag per planted action, in rings around the summit pole. Drafts get none. */
export function flags(view: PlayerView, heightAt: HeightAt): Flag[] {
  const { x: sx, z: sz } = STOPS.summit;
  return view.actions
    .filter((a) => a.stage === 'planted')
    .map((a, i) => {
      const ring = Math.floor(i / FLAGS_PER_RING);
      const angle = ((i % FLAGS_PER_RING) + ring * 0.5) * ((Math.PI * 2) / FLAGS_PER_RING);
      const r = 3 + ring * 1.6;
      const x = sx + Math.cos(angle) * r;
      const z = sz + Math.sin(angle) * r;
      return { action: a.id, x, y: heightAt(x, z), z, yaw: -angle };
    });
}

/** The current phase's stop, where the beam stands. */
export function beacon(view: Pick<PlayerView, 'phase'>): { readonly stop: StopId; readonly x: number; readonly z: number } {
  const stop = PHASE_STOP[view.phase];
  return { stop, x: STOPS[stop].x, z: STOPS[stop].z };
}
