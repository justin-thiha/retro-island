import type { PreviousAction, PrevId } from '../../../retro/types';

/** Where a post's pole meets the ground, in stage pixels. Row 0 is the lowest. */
export interface Spot {
  readonly x: number;
  readonly y: number;
  readonly row: number;
}

type Pt = readonly [x: number, y: number];

export interface TrailLayout {
  readonly width: number;
  readonly height: number;
  readonly rows: number;
  /** The height between two rows. */
  readonly pitch: number;
  /** The size of a post's box. */
  readonly postWidth: number;
  readonly postHeight: number;
  /** The middle of the summit's flat top. */
  readonly summit: { readonly x: number; readonly y: number };
  readonly phone: boolean;
  readonly spots: readonly Spot[];
  /** What the trail runs through, from the shore to the summit. `stops[i]` is the index of post i's point. */
  readonly points: readonly Pt[];
  readonly stops: readonly number[];
}

/** The ground line of a row. A single row stands a little higher, so it is not left at the very bottom. */
export const rowBase = ({ height, rows, pitch }: Pick<TrailLayout, 'height' | 'rows' | 'pitch'>, row: number): number =>
  height - (rows === 1 ? 78 : 44) - row * pitch;

/** Posts in rows of up to four that switch back as the trail climbs: the layout of art/review/lab.html. */
export function trail(count: number, width: number): TrailLayout {
  const phone = width < 600;
  const wide = width >= 990;
  const rows = Math.max(1, Math.ceil(count / 4));
  const perRow = Math.max(1, Math.ceil(count / rows));
  const pitch = phone ? 112 : wide ? 166 : 146;
  const height = (phone ? 286 : wide ? 352 : 330) + Math.max(0.35, rows - 1) * pitch;
  const inset = phone ? 8 : wide ? 70 : 22;
  const step = (width - inset * 2) / perRow;
  const base = (row: number) => rowBase({ height, rows, pitch }, row);

  const spots = Array.from({ length: count }, (_, i): Spot => {
    const row = Math.floor(i / perRow);
    const inRow = Math.min(perRow, count - row * perRow);
    const along = inset + ((perRow - inRow) / 2 + (i % perRow) + 0.5) * step;
    return { x: row % 2 ? width - along : along, y: base(row), row };
  });

  const top = 80;
  const mid = width / 2;
  const points: Pt[] = [[-30, base(0) + 6]];
  const stops: number[] = [];
  spots.forEach((s, i) => {
    const before = spots[i - 1];
    if (before && before.row !== s.row) {
      const edge = s.row % 2 ? width - 12 : 12;
      points.push([edge, before.y - pitch * 0.3], [edge, s.y + pitch * 0.3]);
    }
    stops.push(points.length);
    points.push([s.x, s.y + 4]);
  });
  const side = points.at(-1)![0] < mid ? -1 : 1;
  points.push([mid + side * width * 0.36, top + (phone ? 96 : 128)], [mid + side * width * 0.2, top + 62], [mid + side * 60, top + 16], [mid, top]);

  return {
    width,
    height,
    rows,
    pitch,
    postWidth: Math.min(step - (phone ? 10 : 16), 290),
    postHeight: phone ? 88 : wide ? 136 : 116,
    summit: { x: mid, y: top },
    phone,
    spots,
    points,
    stops,
  };
}

export interface Stone {
  readonly x: number;
  readonly y: number;
  /** Smaller towards the summit. */
  readonly scale: number;
  /** The post this stretch leads to, or null past the last post. */
  readonly leg: number | null;
}

export interface Walk {
  /** The trail as an SVG path. */
  readonly d: string;
  /** How far along the trail each post stands, 0 to 1. */
  readonly at: readonly number[];
  readonly stones: readonly Stone[];
}

const SAMPLES = 24;

/** A Catmull-Rom curve through the layout's points, with stepping stones laid evenly along it. */
export function walk({ points, stops, height, summit, phone }: TrailLayout): Walk {
  let d = `M${points[0]!.join(' ')}`;
  let length = 0;
  const samples: { x: number; y: number; length: number }[] = [{ x: points[0]![0], y: points[0]![1], length }];
  const reached = [0];
  for (let i = 0; i < points.length - 1; i++) {
    const b = points[i]!;
    const c = points[i + 1]!;
    const a = points[i - 1] ?? b;
    const e = points[i + 2] ?? c;
    const p: Pt = [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6];
    const q: Pt = [c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6];
    d += `C${[...p, ...q, ...c].join(' ')}`;
    for (let k = 1; k <= SAMPLES; k++) {
      const t = k / SAMPLES;
      const u = 1 - t;
      const on = (axis: 0 | 1) => u ** 3 * b[axis] + 3 * u * u * t * p[axis] + 3 * u * t * t * q[axis] + t ** 3 * c[axis];
      const last = samples.at(-1)!;
      const [x, y] = [on(0), on(1)];
      length += Math.hypot(x - last.x, y - last.y);
      samples.push({ x, y, length });
    }
    reached.push(length);
  }

  const at = stops.map((stop) => reached[stop]! / length);
  const stones: Stone[] = [];
  const gap = phone ? 25 : 32;
  let next = 1;
  for (let s = gap / 2; s < length - 20; s += gap) {
    while (samples[next]!.length < s) next++;
    const [from, to] = [samples[next - 1]!, samples[next]!];
    const f = (s - from.length) / (to.length - from.length);
    const y = from.y + (to.y - from.y) * f;
    const leg = at.findIndex((post) => s / length <= post + 0.02);
    stones.push({
      x: from.x + (to.x - from.x) * f,
      y,
      scale: 0.5 + 0.5 * Math.min(1, Math.max(0, (y - summit.y) / (height - summit.y))),
      leg: leg === -1 ? null : leg,
    });
  }
  return { d, at, stones };
}

/** After a first mark on `id`: the next unmarked post after it, wrapping, or null when none is left. */
export function nextUnmarked(previous: readonly PreviousAction[], id: PrevId): PrevId | null {
  const i = previous.findIndex((p) => p.id === id);
  const others = [...previous.slice(i + 1), ...previous.slice(0, Math.max(i, 0))];
  return others.find((p) => p.status.kind === 'open')?.id ?? null;
}

/** Whether a post has a draft flag at the summit. */
export const flagged = ({ status }: PreviousAction): boolean => status.kind === 'carried' || status.kind === 'rescoped';

export interface MarkChange {
  readonly id: PrevId;
  /** The post was standing and is now down. */
  readonly fell: boolean;
  /** A draft flag went up at the summit. */
  readonly raised: boolean;
  /** The plank carries new wording. */
  readonly swapped: boolean;
}

/** The posts whose mark differs between two views, whoever changed it. A post new to the list is not a change. */
export function markChanges(before: readonly PreviousAction[], after: readonly PreviousAction[]): readonly MarkChange[] {
  return after.flatMap((p) => {
    const was = before.find((b) => b.id === p.id);
    if (!was || JSON.stringify(was.status) === JSON.stringify(p.status)) return [];
    return [
      {
        id: p.id,
        fell: p.status.kind === 'done' && was.status.kind !== 'done',
        raised: flagged(p) && !flagged(was),
        swapped: p.status.kind === 'rescoped',
      },
    ];
  });
}
