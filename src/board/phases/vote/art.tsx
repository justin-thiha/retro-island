import { useMemo, useState, type CSSProperties } from 'react';
import { LOOK, PALETTE } from '../../../world/look/palette';

/** The ridge behind the wall, in the scene's 1400 by 640 box. */
export const RIDGE = (
  <>
    <defs>
      <linearGradient id="vote-sky" x2="0" y2="1">
        <stop stopColor={LOOK.sky.golden.top} />
        <stop offset=".6" stopColor={LOOK.sky.golden.horizon} />
      </linearGradient>
    </defs>
    <path d="M0 0H1400V640H0Z" fill="url(#vote-sky)" />
    <circle cx="1302" cy="128" r="34" fill={LOOK.sky.golden.sun} />
    <g className="vote-ridge">
      <path d="M168 640L770 38 896 13 1428 384V640Z" style={{ fill: `color-mix(in srgb, ${PALETTE.snow} 88%, ${PALETTE.cliff})` }} />
      <path
        d="M0 397L140 307 280 397 448 288 588 390 784 301 952 397 1148 282 1288 371 1400 320V640H0Z"
        stroke="none"
        style={{ fill: `color-mix(in srgb, ${PALETTE.cliff} 80%, ${PALETTE.cave})` }}
      />
      <path d="M-4 422L420 384 980 410 1404 365V644H-4Z" fill={PALETTE.grassLow} />
      <path d="M0 525L560 499 1400 538V640H0Z" fill={PALETTE.grassMid} stroke="none" />
    </g>
  </>
);

/** `at` is its place in the stack, from the bottom. */
export function Pebble({ at = 0 }: { at?: number }) {
  return (
    <span className="vote-pebble" style={{ '--at': at } as CSSProperties} aria-hidden="true">
      <svg viewBox="0 0 42 20">
        <path d="M2 12L8 4 22 2 34 4 40 10 35 18H8Z" />
        <path className="vote-pebble-shade" d="M6 13L35 13 33 16H9Z" />
      </svg>
    </span>
  );
}

/** `heat` from 0 to 1 is how high the flame stands. */
export function Brazier({ heat }: { heat: number }) {
  return (
    <svg className="vote-brazier" viewBox="0 0 60 84" aria-hidden="true">
      <path d="M18 60L10 82M42 60L50 82M30 60V82" stroke={PALETTE.trunk} strokeWidth="6" />
      <g className="vote-flame" style={{ transform: `scale(${0.25 + 0.75 * heat})` }}>
        <path d="M30 2L42 22 48 32 43 48H17L12 32 20 24Z" fill={PALETTE.ember} />
        <path d="M30 20L38 36 35 48H24L21 36Z" fill={PALETTE.candyYellow} />
      </g>
      <path className="vote-bowl" d="M4 44H56L46 62H14Z" />
    </svg>
  );
}

/** Where the wall stands, in px of the scene: its size, and how far down its top edge is. */
export interface Frame {
  readonly width: number;
  readonly height: number;
  readonly top: number;
}

/** A tall scene gets bigger pieces, never more of them. */
const MAX_FACETS = 80;
const TONES = [75, 87, 100, 81];

function facets({ width, height, top }: Frame) {
  const nx = Math.max(4, Math.round(width / 130));
  const ny = Math.min(Math.max(3, Math.round((height - top) / 120)), Math.floor(MAX_FACETS / nx));
  const jitter = (a: number, b: number) => {
    const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5;
    return s - Math.floor(s) - 0.5;
  };
  const corner = (i: number, k: number) => {
    const x = ((i + (i > 0 && i < nx ? jitter(i, k) * 0.55 : 0)) * width) / nx;
    const y = top + ((k + (k < ny ? jitter(k, i + 9) * 0.5 : 0)) * (height - top)) / ny;
    return { x: Math.round(x), y: Math.round(y) };
  };
  const line = (points: readonly { x: number; y: number }[]) => `M${points.map((p) => `${p.x} ${p.y}`).join('L')}`;
  const pieces: { d: string; style: CSSProperties }[] = [];
  for (let i = 0; i < nx; i++) {
    for (let k = 0; k < ny; k++) {
      const [a, b, c, d] = [corner(i, k), corner(i + 1, k), corner(i + 1, k + 1), corner(i, k + 1)];
      for (const [q, piece] of [[a, b, c], [a, c, d]].entries()) {
        const n = pieces.length;
        const dx = ((piece[0]!.x + piece[1]!.x + piece[2]!.x) / 3 - width / 2) * 0.5 + ((n % 5) - 2) * 16;
        pieces.push({
          d: `${line(piece)}Z`,
          style: {
            '--tone': `${TONES[Math.floor((jitter(i * 3 + q, k * 5) + 0.5) * TONES.length)]}%`,
            '--dx': `${Math.round(dx)}px`,
            '--up': `${-50 - (n % 4) * 22}px`,
            '--down': `${150 + (n % 5) * 30}px`,
            '--turn': `${((n % 7) - 3) * 16}deg`,
          } as CSSProperties,
        });
      }
    }
  }
  return { pieces, edge: line(Array.from({ length: nx + 1 }, (_, i) => corner(i, 0))) };
}

/** One wall in front of the ridge. Its facets are its break pieces, so it breaks at the size it last stood at. */
export function Wall({ state, frame }: { state: 'standing' | 'breaking'; frame: Frame }) {
  const [stood, setStood] = useState(frame);
  if (state === 'standing' && stood !== frame) setStood(frame);
  const { pieces, edge } = useMemo(() => facets(stood), [stood]);
  if (stood.width === 0) return null;
  return (
    <div className="vote-wall" aria-hidden="true" data-vote-wall={state}>
      <svg width={stood.width} height={stood.height}>
        {pieces.map(({ d, style }, i) => (
          <path key={i} className="vote-shard" d={d} style={style} data-vote-shard />
        ))}
        {state === 'standing' && <path className="vote-wall-edge" d={edge} />}
      </svg>
    </div>
  );
}
