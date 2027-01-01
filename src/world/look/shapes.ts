// Procedural shapes from the look-dev lab, for props no kit piece matches: the monoliths,
// the card blocks, the cave mouth, the compass, the brazier and the signposts.

import { BoxGeometry, BufferAttribute, Color, ExtrudeGeometry, Shape, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PALETTE, type PaletteRole } from './palette';
import type { Paint } from './toon';

/** A box with rounded edges in its width and height, bevelled front and back. */
export function roundedBox(w: number, h: number, d: number, radius: number): BufferGeometry {
  const r = Math.min(radius, w / 2 - 0.001, h / 2 - 0.001);
  const s = new Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  const bevel = Math.min(r, d / 4);
  const g = new ExtrudeGeometry(s, { depth: d - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.6, bevelSegments: 2, curveSegments: 4 });
  g.translate(0, 0, -(d - 2 * bevel) / 2);
  g.deleteAttribute('uv');
  return g;
}

/** A card block: a rounded cube in card colour, centred on its origin. */
export function cardBody(size: number): BufferGeometry {
  return roundedBox(size, size, size, size * 0.12);
}

function box(w: number, h: number, d: number, y: number): BufferGeometry {
  const g = new BoxGeometry(w, h, d);
  g.translate(0, y, 0);
  g.deleteAttribute('uv');
  return g;
}

/** The column colour on a block: a band round its lower half, and on a revealed card its top face too. */
export function cardAccent(size: number, faceUp: boolean): BufferGeometry {
  const band = box(size * 1.02, size * 0.16, size * 1.02, -size * 0.2);
  return faceUp ? mergeGeometries([band, box(size * 0.78, size * 0.04, size * 0.78, size * 0.5)])! : band;
}

/** An arched opening, standing on y = 0 and facing +z. */
export function archShape(halfWidth: number, wallHeight: number): Shape {
  const s = new Shape();
  s.moveTo(-halfWidth, 0);
  s.lineTo(halfWidth, 0);
  s.lineTo(halfWidth, wallHeight);
  s.absarc(0, wallHeight, halfWidth, 0, Math.PI, false);
  s.lineTo(-halfWidth, 0);
  return s;
}

/** A palette role, 'white' for a tint to paint, or a #rrggbb colour that comes from another spec (a player's house-head colour). */
export type PartPaint = Paint | `#${string}`;

/** Geometries merged into one, each part painted its role's colour in its vertices. */
export function paintedParts(parts: readonly (readonly [BufferGeometry, PartPaint])[]): BufferGeometry {
  const c = new Color();
  return mergeGeometries(
    parts.map(([g, role]) => {
      const flat = g.index ? g.toNonIndexed() : g;
      flat.deleteAttribute('uv');
      const colours = new Float32Array(flat.getAttribute('position').count * 3);
      c.set(role === 'white' ? '#ffffff' : role.startsWith('#') ? role : PALETTE[role as PaletteRole]);
      for (let i = 0; i < colours.length; i += 3) c.toArray(colours, i);
      flat.setAttribute('color', new BufferAttribute(colours, 3));
      return flat;
    }),
  )!;
}
