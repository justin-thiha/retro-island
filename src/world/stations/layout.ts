// Where the world puts each piece of the view. Pure placement, no React or three.js:
// components feed these straight into instanced meshes, and the tests pin the counts.

import type { PlayerView } from '../../retro/project';
import look from '../../../art/island/look.json';
import type { ColumnId, ColumnSpec, Format } from '../../retro/formats';
import { isTodo } from '../../retro/rules';
import { PHASES, type ActionId, type Author, type CardId, type DraftId, type ThemeId, type Todo, type Topic } from '../../retro/types';
import { PHASE_STOP, STOPS, type StopId } from '../ground/stops';

export type HeightAt = (x: number, z: number) => number;

export interface Point {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface Block extends Point {
  readonly column: ColumnId;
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
export const BLOCK_STEP = 1.17;
/** Each cube in a tower is turned this much from the one under it. */
export const BLOCK_TURN = 0.35;

/** The meadow's stones, laid out in its own frame, turned to face the trail. */
export const MONOLITH = look.stations.meadow.monoliths;
const ROW_SPACING = 1.6;

interface Layout {
  /** Card blocks in a row in front of each stone. */
  readonly row: number;
  /** Per stone: x across, z toward the trail, height above the ground. */
  readonly spots: readonly (readonly [number, number, number])[];
}
const LAYOUTS = MONOLITH.layouts as unknown as Readonly<Record<string, Layout>>;

function layoutOf(format: Format): Layout {
  const layout = LAYOUTS[format.columns.length];
  if (layout === undefined) throw new Error(`no monolith layout for ${format.columns.length} columns`);
  return layout;
}

function meadowPoint(lx: number, lz: number): { readonly x: number; readonly z: number } {
  const { x, z } = STOPS.meadow;
  const c = Math.cos(MONOLITH.yaw);
  const s = Math.sin(MONOLITH.yaw);
  return { x: x + lx * c + lz * s, z: z - lx * s + lz * c };
}

export interface Monolith {
  readonly column: ColumnSpec;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly height: number;
}

/** One per column of the format, in its order. */
export function monoliths(format: Format): Monolith[] {
  const { spots } = layoutOf(format);
  return format.columns.map((column, i) => {
    const [lx, lz, height] = spots[i]!;
    return { column, ...meadowPoint(lx, lz), yaw: MONOLITH.yaw - (lx / 10.5) * MONOLITH.fan, height };
  });
}

/** The k-th block in front of a column's monolith, in rows walking toward the trail. */
function gatherSpot(format: Format, i: number, k: number, heightAt: HeightAt): Block {
  const { row, spots } = layoutOf(format);
  const [lx, lz] = spots[i]!;
  const { x, z } = meadowPoint(lx + ((k % row) - (row - 1) / 2) * ROW_SPACING, lz + 3.4 + Math.floor(k / row) * ROW_SPACING);
  return { column: format.columns[i]!.id, x, y: heightAt(x, z) + BLOCK_SIZE / 2, z, yaw: MONOLITH.yaw };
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
  view.format.columns.forEach(({ id: column }, i) => {
    let k = 0;
    const next = () => gatherSpot(view.format, i, k++, heightAt);
    for (const c of view.cards) if (c.column === column && c.theme === null) revealed.push({ ...next(), card: c.id, author: c.author });
    for (const m of view.myCards) if (m.column === column && m.ref.kind === 'draft') drafts.push({ ...next(), draft: m.ref.id });
    for (let n = 0; n < (view.pending[column] ?? 0); n++) faceDown.push(next());
  });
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
export const PLATE_OFFSET = BLOCK_SIZE / 2 + 0.01;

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

/**
 * Where the tally cover stands (T71): beside the towers, on the trail side of the ridge, since they grow the
 * other way. Clear of them, their braziers, the benches, the cave, the sign and everyone arriving (layout.test.ts).
 */
export const COVER = { x: STOPS.ridge.x - 2, z: STOPS.ridge.z + 5.4 } as const;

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
      .map((c, k): CardBlock => ({ column: c.column, card: c.id, author: c.author, x, y: y + 0.2 + BLOCK_SIZE / 2 + k * BLOCK_STEP, z, yaw: k * BLOCK_TURN }));
    return { theme: theme.id, name: theme.name, base: { x, y, z }, cards, top: y + 0.2 + cards.length * BLOCK_STEP };
  });
}

export const PEBBLE_RADIUS = 0.3;

export interface Pebble extends Point {
  readonly theme: ThemeId;
}

/**
 * While voting is open the viewer sees only their own pebbles. Once it closes, every
 * tower carries its full tally.
 */
export function pebbles(view: PlayerView, built: readonly Tower[]): Pebble[] {
  const votes = view.votes;
  const count = (theme: ThemeId): number =>
    votes.kind === 'closed' ? (votes.tallies[theme] ?? 0) : votes.mine.filter((t) => t === theme).length;
  return built.flatMap((t) =>
    Array.from({ length: count(t.theme) }, (_, k): Pebble => ({
      theme: t.theme,
      x: t.base.x + Math.cos(k * 2.1) * 0.35,
      y: t.top + PEBBLE_RADIUS + Math.floor(k / 3) * 0.3,
      z: t.base.z + Math.sin(k * 2.1) * 0.35,
    })),
  );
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
  readonly kind: Todo['kind'];
  readonly yaw: number;
  /** Still a draft: the cloth is rolled at the pole, and nobody votes on it. */
  readonly furled: boolean;
}

const FLAGS_PER_RING = 8;

/** One flag per action or experiment, drafts included, in rings around the summit pole. A draft keeps its spot when it is planted. Insights get none. */
export function flags(view: Pick<PlayerView, 'actions'>, heightAt: HeightAt): Flag[] {
  const { x: sx, z: sz } = STOPS.summit;
  return view.actions.filter(isTodo).map((a, i) => {
    const ring = Math.floor(i / FLAGS_PER_RING);
    const angle = ((i % FLAGS_PER_RING) + ring * 0.5) * ((Math.PI * 2) / FLAGS_PER_RING);
    const r = 3 + ring * 1.6;
    const x = sx + Math.cos(angle) * r;
    const z = sz + Math.sin(angle) * r;
    return { action: a.id, kind: a.kind, x, y: heightAt(x, z), z, yaw: -angle, furled: a.stage === 'draft' };
  });
}

export interface Lantern extends Point {
  readonly action: ActionId;
}

const LANTERN = look.stations.summit.lantern;
/** The way back down the trail from the summit's centre. */
const WALK = Math.atan2(STOPS.ridge.z - STOPS.summit.z, STOPS.ridge.x - STOPS.summit.x);

/** One lantern per planted insight, on the rim either side of the walk up and never on it (look.json `lantern.layout`). */
export function lanterns(view: Pick<PlayerView, 'actions'>, heightAt: HeightAt): Lantern[] {
  const { r, start, step, perSide, row } = LANTERN.layout;
  const { x: sx, z: sz } = STOPS.summit;
  return view.actions
    .filter((a) => a.kind === 'insight' && a.stage === 'planted')
    .map((a, i) => {
      const pair = Math.floor(i / 2);
      const away = ((start + (pair % perSide) * step) * Math.PI) / 180;
      const angle = WALK + (i % 2 === 0 ? away : -away);
      const out = r + Math.floor(pair / perSide) * row;
      const at = (d: number) => ({ x: sx + Math.cos(angle) * d, z: sz + Math.sin(angle) * d });
      const { x, z } = at(out);
      const foot = at(out + LANTERN.foot);
      return { action: a.id, x, y: Math.min(heightAt(x, z), heightAt(foot.x, foot.z)), z };
    });
}

/** The current phase's stop, where the beam stands. */
export function beacon(view: Pick<PlayerView, 'phase'>): { readonly stop: StopId; readonly x: number; readonly z: number } {
  const stop = PHASE_STOP[view.phase];
  return { stop, x: STOPS[stop].x, z: STOPS[stop].z };
}
