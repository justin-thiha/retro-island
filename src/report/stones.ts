// The island's stones as flat drawings: the many-sided slabs of the trail, seen at the game's
// angle, with one lit top and one shaded side. Pure geometry, so the same stone is drawn as JSX
// in the report and as a tile string for the trail. `seed` varies a stone; nothing is random,
// so the same notes always draw the same report.

export interface Point {
  readonly x: number;
  readonly y: number;
}

const SIDES = 9;

/** How much ink darkens the side the sun does not reach. */
export const SHADE = 0.26;

/** A repeatable value in [0, 1) for a seed and a corner. */
function jitter(seed: number, corner: number): number {
  const v = Math.sin(seed * 12.9898 + corner * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

export interface Slab {
  /** The lit top face. */
  readonly top: string;
  /** Top and side together: the shape the ink goes around. */
  readonly body: string;
}

const points = (ps: readonly Point[]): string => ps.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

/** A stone centred on (cx, cy), rx by ry across its top and `depth` thick. */
export function slab(cx: number, cy: number, rx: number, ry: number, depth: number, seed: number): Slab {
  const ring = Array.from({ length: SIDES }, (_, i): Point => {
    const angle = ((i + 0.6 * jitter(seed, i)) / SIDES) * 2 * Math.PI;
    const r = 0.92 + 0.08 * jitter(seed + 7, i);
    return { x: cx + Math.cos(angle) * rx * r, y: cy + Math.sin(angle) * ry * r };
  });
  const at = (better: (a: Point, b: Point) => boolean) => ring.reduce((best, p, i) => (better(p, ring[best]!) ? i : best), 0);
  const right = at((a, b) => a.x > b.x);
  const left = at((a, b) => a.x < b.x);
  // Corners run clockwise on screen: right to left passes under the front, left to right over the back.
  const walk = (from: number, to: number): Point[] => {
    const out = [ring[from]!];
    for (let i = from; i !== to; ) out.push(ring[(i = (i + 1) % SIDES)]!);
    return out;
  };
  const front = walk(right, left).map((p) => ({ x: p.x, y: p.y + depth }));
  return { top: points(ring), body: points([...front, ...walk(left, right)]) };
}

/** A strip of trail, as a CSS background that repeats down the page: two stones, then grass. */
export function trailTile(stone: string, ink: string): string {
  const draw = (s: Slab) =>
    `<polygon points="${s.body}" fill="${stone}" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/><polygon points="${s.body}" fill="${ink}" opacity="${SHADE}"/><polygon points="${s.top}" fill="${stone}"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="88" height="104" viewBox="0 0 88 104" preserveAspectRatio="none">${draw(slab(34, 22, 22, 12, 7, 3))}${draw(slab(54, 70, 24, 13, 7, 5))}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
