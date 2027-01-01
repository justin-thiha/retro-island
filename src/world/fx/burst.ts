// An fx.json layer turned into particles, as spawn() in art/motion/fx-lab.html does. The random numbers come in
// the lab's own order from the lab's own seeds, so a burst is the one in the renders and the same for everyone.

import { Color, Vector3 } from 'three';
import { particleScale, type FxTier } from '../../app/motion';
import { PALETTE, type PaletteRole } from '../look/palette';
import type { Dissolve, Pool } from './pool';

/** One of fx.json's `effects.*.layers`. */
export interface Layer {
  readonly shape: string;
  readonly count: number;
  readonly lifeMs: number;
  readonly lifeVar: number;
  readonly delayMs: number;
  readonly staggerMs?: number;
  readonly sizes: readonly number[];
  readonly speed: readonly number[];
  readonly drag: number;
  readonly gravity: number;
  readonly swirl?: number;
  readonly colours: readonly string[];
  readonly blend: string;
  readonly dissolve: string;
  readonly emit: { readonly dir: string; readonly cone: number; readonly radius: number; readonly y: number; readonly line?: number };
  readonly tiers: { readonly medium: number };
}

/** A place a layer's particles leave from. They take the sources in turn. */
export interface Source {
  readonly x: number;
  readonly z: number;
  /** The ground they bounce on. */
  readonly ground: number;
  /** Metres above the layer's own height. */
  readonly lift?: number;
  readonly delayMs?: number;
  /** How far the ground rises per metre along x and along z. Level if left out. */
  readonly slope?: Flat;
  /** The unit direction something long lies in, for `emit.line`. */
  readonly along?: Flat;
}

interface Flat {
  readonly x: number;
  readonly z: number;
}

/** Metres either side the slope is read over. */
const NEAR = 0.6;

/** A spot on the ground and how it slopes there. */
export function onGround(heightAt: (x: number, z: number) => number, x: number, z: number): Source {
  const rise = (dx: number, dz: number) => (heightAt(x + dx, z + dz) - heightAt(x - dx, z - dz)) / (2 * NEAR);
  return { x, z, ground: heightAt(x, z), slope: { x: rise(NEAR, 0), z: rise(0, NEAR) } };
}

export function rng(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const lerp = (from: number, to: number, t: number): number => from + (to - from) * t;
export const roleColour = (role: string): Color => new Color(PALETTE[role as PaletteRole]);

const TAU = Math.PI * 2;
const GOLDEN = 2.39996;
const SIZE_ORDER = [0, 1, 0, 2, 1, 0, 0, 1, 2, 0];
const FLOOR = 0.02;
/** A line starts this far from its foot. */
const LINE_FROM = 0.3;
const LEVEL: Flat = { x: 0, z: 0 };

/** The share of a layer that flies. Soft layers have none on Medium. */
export const layerShare = (layer: Pick<Layer, 'tiers'>, tier: FxTier, reduced: boolean): number =>
  tier === 'medium' && !reduced ? layer.tiers.medium : particleScale(tier, reduced);

function direction({ dir, cone }: Layer['emit'], r: () => number, out: Vector3): Vector3 {
  const a = r() * TAU;
  if (dir === 'none') return out.set(0, 0, 0);
  if (dir === 'sphere') {
    const y = r() * 2 - 1;
    const h = Math.sqrt(1 - y * y);
    return out.set(Math.cos(a) * h, y, Math.sin(a) * h);
  }
  const spread = (cone * Math.PI) / 180;
  if (dir === 'ground') {
    const up = r() * spread;
    return out.set(Math.cos(a) * Math.cos(up), Math.sin(up), Math.sin(a) * Math.cos(up));
  }
  const off = Math.sqrt(r()) * spread;
  return out.set(Math.cos(a) * Math.sin(off), Math.cos(off), Math.sin(a) * Math.sin(off));
}

/** Even turns round the circle, or over the sphere of each source, so a small count never leans to one side. */
function even(dir: Vector3, kind: string, i: number, n: number, sources: number, r: () => number): void {
  if (kind === 'sphere') {
    const nth = Math.floor(i / sources);
    const y = 1 - ((nth + 0.5) / Math.ceil(n / sources)) * 2;
    const h = Math.sqrt(1 - y * y);
    dir.set(Math.cos(nth * GOLDEN) * h, y, Math.sin(nth * GOLDEN) * h);
  } else if (kind !== 'none') {
    const a = kind === 'ground' ? ((i + r() * 0.7) / n) * TAU : i * GOLDEN + r() * 0.8;
    const h = Math.hypot(dir.x, dir.z);
    dir.x = Math.cos(a) * h;
    dir.z = Math.sin(a) * h;
  }
}

interface BurstOptions {
  /** The layer's place in its effect, which picks the lab's seed for it. */
  readonly nth?: number;
  readonly delayMs?: number;
  /** Each source takes one of the layer's colours, instead of each particle. */
  readonly colourPerSource?: boolean;
}

export function burst(pool: Pool, layer: Layer, sources: readonly Source[], share: number, { nth = 0, delayMs = 0, colourPerSource = false }: BurstOptions = {}): void {
  const n = Math.round(layer.count * share);
  const r = rng(97 + nth * 31);
  const colours = layer.colours.map(roleColour);
  const { emit } = layer;
  pool.spawn(n, (p, i) => {
    const k = i % sources.length;
    const from = sources[k]!;
    const dir = direction(emit, r, p.velocity);
    even(dir, emit.dir, i, n, sources.length, r);
    const speed = lerp(layer.speed[0]!, layer.speed[1]!, r());
    const { slope = LEVEL, along = LEVEL } = from;
    const line = emit.line ? LINE_FROM + r() * emit.line : 0;
    const x = dir.x * emit.radius + along.x * line;
    const z = dir.z * emit.radius + along.z * line;
    const ground = from.ground + x * slope.x + z * slope.z;
    p.position.set(from.x + x, ground + emit.y + (from.lift ?? 0), from.z + z);
    dir.y += dir.x * slope.x + dir.z * slope.z;
    dir.multiplyScalar(speed);
    p.up.set(-slope.x, 1, -slope.z).normalize();
    p.delay = (delayMs + layer.delayMs + (from.delayMs ?? 0) + (layer.staggerMs ?? 0) * r()) / 1000;
    p.life = (layer.lifeMs * (1 + (r() * 2 - 1) * layer.lifeVar)) / 1000;
    p.size = layer.sizes[SIZE_ORDER[i % SIZE_ORDER.length]!]!;
    p.colour.copy(colours[(colourPerSource ? k : i) % colours.length]!);
    p.drag = layer.drag;
    p.gravity = layer.gravity;
    p.floor = ground + FLOOR;
    p.dissolve = layer.shape === 'ring' ? 'spread' : (layer.dissolve as Dissolve);
    p.swirl = layer.swirl ?? 0;
    p.phase[0] = r() * TAU;
    p.spin = r() * 2 - 1;
    p.phase[1] = r() * TAU;
  });
}
