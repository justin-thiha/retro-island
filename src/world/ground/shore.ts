// How far each spot of sea lies from the waterline the land mesh draws, for the shore's foam (T130).
// Pure and three-free: it reads triangles, so any land the game draws gets its foam from the same code.

/** One straight piece of the drawn waterline. */
export type Segment = readonly [x0: number, z0: number, x1: number, z1: number];

/** A square of texels centred on the origin, wide enough for every horizon island and its foam. */
const SIZE = 560;
export const SHORE_TEXELS = 1120;
const STEP = SIZE / SHORE_TEXELS;
/** Metres under land and out to sea that a byte spans. */
const NEAR = -2;
const FAR = 14;

export interface ShoreField {
  /** Signed metres to the waterline, negative under land: 0 to 255 for `near` to `far`, rows along x. */
  readonly data: Uint8Array;
  readonly size: number;
  readonly near: number;
  readonly far: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** A metre as a texel index, whole at a texel's centre. */
const texel = (v: number) => (v + SIZE / 2) / STEP - 0.5;
const centre = (i: number) => (i + 0.5) * STEP - SIZE / 2;
const first = (v: number) => clamp(Math.ceil(texel(v)), 0, SHORE_TEXELS);
const last = (v: number) => clamp(Math.floor(texel(v)), -1, SHORE_TEXELS - 1);

/** Where unindexed triangles (x, y, z a corner) cross the sea's surface at y = 0. */
export function waterline(land: ArrayLike<number>): Segment[] {
  const out: Segment[] = [];
  for (let t = 0; t < land.length; t += 9) {
    const cut: number[] = [];
    for (let e = 0; e < 3; e++) {
      const a = t + e * 3;
      const b = t + ((e + 1) % 3) * 3;
      const [ya, yb] = [land[a + 1]!, land[b + 1]!];
      if (ya > 0 === yb > 0) continue;
      const k = ya / (ya - yb);
      cut.push(land[a]! + (land[b]! - land[a]!) * k, land[a + 2]! + (land[b + 2]! - land[a + 2]!) * k);
    }
    if (cut.length === 4) out.push(cut as unknown as Segment);
  }
  return out;
}

/** Marks the texels whose centre lies under land standing above the sea. */
function markLand(land: ArrayLike<number>): Uint8Array {
  const dry = new Uint8Array(SHORE_TEXELS * SHORE_TEXELS);
  for (let t = 0; t < land.length; t += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = [land[t]!, land[t + 1]!, land[t + 2]!, land[t + 3]!, land[t + 4]!, land[t + 5]!, land[t + 6]!, land[t + 7]!, land[t + 8]!];
    if (ay <= 0 && by <= 0 && cy <= 0) continue;
    const area = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (area === 0) continue;
    const [i0, i1] = [first(Math.min(ax, bx, cx)), last(Math.max(ax, bx, cx))];
    const j1 = last(Math.max(az, bz, cz));
    for (let j = first(Math.min(az, bz, cz)); j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const [x, z] = [centre(i) - cx, centre(j) - cz];
        const a = ((bz - cz) * x + (cx - bx) * z) / area;
        const b = ((cz - az) * x + (ax - cx) * z) / area;
        if (a < -1e-6 || b < -1e-6 || a + b > 1 + 1e-6) continue;
        if (a * ay + b * by + (1 - a - b) * cy > 0) dry[j * SHORE_TEXELS + i] = 1;
      }
    }
  }
  return dry;
}

/** The field for a land mesh's unindexed positions. */
export function bakeShore(land: ArrayLike<number>): ShoreField {
  const squared = new Float32Array(SHORE_TEXELS * SHORE_TEXELS).fill(FAR * FAR);
  for (const [x0, z0, x1, z1] of waterline(land)) {
    const [dx, dz] = [x1 - x0, z1 - z0];
    const length = dx * dx + dz * dz || 1;
    const [i0, i1] = [first(Math.min(x0, x1) - FAR), last(Math.max(x0, x1) + FAR)];
    const j1 = last(Math.max(z0, z1) + FAR);
    for (let j = first(Math.min(z0, z1) - FAR); j <= j1; j++) {
      const z = centre(j) - z0;
      for (let i = i0; i <= i1; i++) {
        const x = centre(i) - x0;
        const k = clamp((x * dx + z * dz) / length, 0, 1);
        const d = (x - k * dx) ** 2 + (z - k * dz) ** 2;
        const at = j * SHORE_TEXELS + i;
        if (d < squared[at]!) squared[at] = d;
      }
    }
  }
  const dry = markLand(land);
  const data = new Uint8Array(squared.length);
  for (let i = 0; i < data.length; i++) {
    const d = Math.sqrt(squared[i]!);
    data[i] = Math.round(((clamp(dry[i] ? -d : d, NEAR, FAR) - NEAR) / (FAR - NEAR)) * 255);
  }
  return { data, size: SIZE, near: NEAR, far: FAR };
}

/** Signed metres to the drawn waterline, blended between texels as the sea's shader reads it. */
export function shoreDistance({ data, near, far }: ShoreField, x: number, z: number): number {
  const u = clamp(texel(x), 0, SHORE_TEXELS - 1);
  const v = clamp(texel(z), 0, SHORE_TEXELS - 1);
  const [i, j] = [Math.min(Math.floor(u), SHORE_TEXELS - 2), Math.min(Math.floor(v), SHORE_TEXELS - 2)];
  const [fu, fv] = [u - i, v - j];
  const at = (di: number, dj: number) => data[(j + dj) * SHORE_TEXELS + i + di]!;
  const byte = (at(0, 0) * (1 - fu) + at(1, 0) * fu) * (1 - fv) + (at(0, 1) * (1 - fu) + at(1, 1) * fu) * fv;
  return near + (byte / 255) * (far - near);
}

/** The foam's clock after a frame of `dt` seconds. Reduced motion holds it still. */
export function foamTime(time: number, dt: number, speed: number, reduced: boolean): number {
  return reduced ? time : time + dt * speed;
}
