// The sign at the ridge that shows the running topic and its note (T85), placed from look.json,
// and what text goes where on its board. Pure, so the ground's colliders, the fixture and the
// tests share one placement, and the caller brings the canvas's own text measurer.

import look from '../../../art/island/look.json';
import type { Collider } from '../ground/ground';
import { STOPS } from '../ground/stops';
import { wrapInline, type Font, type Measure } from '../sheetLayout';

const S = look.stations.ridge.sign;

export const SIGN = { ...S, x: STOPS.ridge.x + S.x, z: STOPS.ridge.z + S.z };

/** The point `along` metres from the sign's middle, to the reader's right. */
export function signPoint(along: number): { readonly x: number; readonly z: number } {
  return { x: SIGN.x + Math.cos(SIGN.yaw) * along, z: SIGN.z - Math.sin(SIGN.yaw) * along };
}

/** Each post's middle, from the sign's. */
export const POST_ALONG = (SIGN.board.width + SIGN.post.width) / 2;

const COLLIDER_R = 0.35;
const COLLIDER_COUNT = Math.ceil(POST_ALONG / COLLIDER_R) + 1;

/** A row of circles from post to post: one circle round the whole sign would hold readers two metres off it. */
export const SIGN_COLLIDERS: readonly Collider[] = Array.from({ length: COLLIDER_COUNT }, (_, i) => ({
  ...signPoint(-POST_ALONG + (i / (COLLIDER_COUNT - 1)) * POST_ALONG * 2),
  r: COLLIDER_R,
}));

/** The board in layout units; the painter scales it to pixels. */
export const FACE = { width: 1024, height: Math.round((1024 * SIGN.board.height) / SIGN.board.width), margin: 48 } as const;

const LARGEST = 56;
/** Below this, a note's line breaks give way to larger type. Any note then fits at about this size. */
const SMALLEST_WITH_BREAKS = 30;
const TITLE = 1.3;
const LEAD = 1.25;
const GAP = 0.4;

export interface SignLine {
  readonly text: string;
  readonly x: number;
  /** The baseline. */
  readonly y: number;
  readonly font: Font;
}

function layoutAt(name: string, paragraphs: readonly string[], size: number, measure: Measure): { readonly lines: SignLine[]; readonly bottom: number } {
  const width = FACE.width - FACE.margin * 2;
  const lines: SignLine[] = [];
  let y: number = FACE.margin;
  const put = (text: string, font: Font) => {
    for (const line of wrapInline([{ text, bold: font.bold }], width, font.size, measure)) {
      for (const seg of line) lines.push({ text: seg.text, x: FACE.margin + seg.x, y: y + font.size, font });
      y += font.size * LEAD;
    }
  };
  put(name, { size: size * TITLE, bold: true });
  y += size * GAP;
  for (const p of paragraphs) put(p, { size, bold: false });
  return { lines, bottom: y };
}

/** The topic's name over its note, at the largest type that fits the whole of both on the board. */
export function layoutSign(name: string, note: string, measure: Measure): readonly SignLine[] {
  const fits = (bottom: number) => bottom <= FACE.height - FACE.margin / 2;
  const kept = note === '' ? [] : note.split('\n');
  for (let size = LARGEST; size >= SMALLEST_WITH_BREAKS; size -= 2) {
    const out = layoutAt(name, kept, size, measure);
    if (fits(out.bottom)) return out.lines;
  }
  let size = LARGEST;
  let out = layoutAt(name, [note.replace(/\s+/g, ' ')], size, measure);
  while (!fits(out.bottom) && size > 2) out = layoutAt(name, [note.replace(/\s+/g, ' ')], (size -= 2), measure);
  return out.lines;
}
