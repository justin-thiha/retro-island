// The teleport iris's shape (fx.json covers.teleport.outline): x right and y up, in half screen heights from its centre.

export type Outline = readonly (readonly [number, number])[];

/** How many times its own size the outline must be drawn to hold everything from its centre to the point: 1 on its edge, more outside. */
export function gauge(outline: Outline, x: number, y: number): number {
  const length = Math.hypot(x, y);
  const [dx, dy] = length > 1e-5 ? [x / length, y / length] : [1, 0];
  let radius = Infinity;
  outline.forEach(([ax, ay], i) => {
    const [bx, by] = outline[(i + 1) % outline.length]!;
    const [ex, ey] = [bx - ax, by - ay];
    const turn = dx * ey - dy * ex;
    if (Math.abs(turn) < 1e-6) return;
    const along = (ax * ey - ay * ex) / turn;
    const across = (ax * dy - ay * dx) / turn;
    if (along > 0 && across >= -1e-4 && across <= 1.0001) radius = Math.min(radius, along);
  });
  return length / radius;
}

/** Fine enough to meet the sliver where the chimney stands behind the roof. */
const STEPS = 128;
/** Covers what lies between two steps. */
const MARGIN = 1.01;

/** The gauge of the farthest point on screen from the centre (`cx`, `cy`, 0 to 1 from the bottom left), where the iris starts to close. */
export function reach(outline: Outline, cx: number, cy: number, aspect: number): number {
  let far = 0;
  for (let i = 0; i <= STEPS; i++) {
    const k = i / STEPS;
    for (const [u, v] of [[k, 0], [k, 1], [0, k], [1, k]] as const) far = Math.max(far, gauge(outline, (u - cx) * 2 * aspect, (v - cy) * 2));
  }
  return far * MARGIN;
}
