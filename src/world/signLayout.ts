// Where each signpost stands, relative to the signs stop centre. Free of three.js
// so the layout is unit-tested on its own.

export interface SignSpot {
  readonly x: number;
  readonly z: number;
  /** Yaw that turns a board's front (+z) toward the stop centre. */
  readonly ry: number;
}

/** A done post on the ground: tipped back from upright, and raised so its boards rest on the grass. */
export const FLAT = { lean: -Math.PI / 2, lift: 0.12 } as const;

/** Up to this many share one ring; more split into an inner and an outer ring. */
const ONE_RING = 6;
const RING = { single: 5, inner: 4, outer: 7 } as const;

function ring(count: number, radius: number, offset: number): SignSpot[] {
  return Array.from({ length: count }, (_, i) => {
    const a = offset + (i / count) * Math.PI * 2;
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius;
    return { x, z, ry: Math.atan2(-x, -z) };
  });
}

export function signLayout(count: number): SignSpot[] {
  if (count <= ONE_RING) return ring(count, RING.single, 0);
  const inner = Math.floor(count / 2);
  const outer = count - inner;
  return [...ring(inner, RING.inner, 0), ...ring(outer, RING.outer, Math.PI / outer)];
}
