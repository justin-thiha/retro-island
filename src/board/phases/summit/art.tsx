// The summit's drawings, from art/actions/lab.html, with the experiment's notched cloth and the
// insight's stone lantern as the island has them (look.json). Colours are palette roles in summit.css.

import type { CSSProperties, ReactNode } from 'react';
import type { OutcomeKind } from '../../../retro/types';
import { LOOK, PALETTE } from '../../../world/look/palette';

const STARS = Array.from({ length: 46 }, (_, i) => ({ x: ((i * 0.618) % 1) * 1400, y: ((i * 0.377) % 1) * 420, r: 1 + (i % 3) * 0.7 }));

/** The sky behind the scene. Night lies over dusk and fades in once the retro is finished. */
export function Sky({ night }: { night: boolean }) {
  const golden = LOOK.sky.golden;
  return (
    <>
      <defs>
        <linearGradient id="summit-dusk" x2="0" y2="1">
          <stop stopColor={golden.top} />
          <stop offset="1" stopColor={golden.horizon} />
        </linearGradient>
        <linearGradient id="summit-night" x2="0" y2="1">
          <stop style={{ stopColor: `color-mix(in srgb, ${golden.top} 38%, ${PALETTE.cave})` }} />
          <stop offset="0.7" style={{ stopColor: `color-mix(in srgb, ${PALETTE.cliff} 55%, ${PALETTE.cave})` }} />
          <stop offset="1" style={{ stopColor: `color-mix(in srgb, ${golden.horizon} 60%, ${PALETTE.cliff})` }} />
        </linearGradient>
      </defs>
      <path d="M0 0H1400V640H0Z" fill="url(#summit-dusk)" />
      <g className="summit-night" style={{ opacity: night ? 1 : 0 }}>
        <path d="M0 0H1400V640H0Z" fill="url(#summit-night)" />
        {STARS.map((s, i) => (
          <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={PALETTE.card} />
        ))}
      </g>
    </>
  );
}

const CLOUD = 'M0 30L12 10 38 4 58 -8 92 0 112 14 138 18 148 34 120 42 20 42Z';

/** The sea, the low sun and two clouds, which sit on the first terrace however high it stands. */
export const Horizon = () => (
  <>
    <svg className="summit-sun" viewBox="0 0 76 38">
      <circle cx="38" cy="38" r="38" fill={LOOK.sky.golden.sun} />
    </svg>
    <svg className="summit-cloud" viewBox="-4 -12 156 58">
      <path d={CLOUD} />
    </svg>
    <svg className="summit-cloud" viewBox="-4 -12 156 58">
      <path d={CLOUD} />
    </svg>
  </>
);

const edge = (steps: number) =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    return `${(t * 1000).toFixed(0)} ${(8 + Math.abs(t * 2 - 1) ** 4 * 16 + (((i * 37) % 5) - 2) * 3).toFixed(0)}`;
  }).join(' ');
const EDGES = [edge(11), edge(9)] as const;

/** The snow edge a row of flags stands on. The snow under it is the terrace's own background. */
export function SnowEdge({ row }: { row: number }) {
  const line = EDGES[row === 0 ? 0 : 1];
  return (
    <svg viewBox="0 0 1000 36" preserveAspectRatio="none">
      <path className="summit-snow" d={`M-9 40L${line} 1009 40Z`} />
      <path className="summit-snow-edge" d={`M${line}`} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

// An experiment's tail is notched, so its shape tells it from an action as well as its colour. Each cloth is
// a middle that stretches and two hems that do not: [cloth, its ink, what is painted on it].
const HEMS = {
  top: ['M0 5Q25 -2 50 5T99 4V12H0Z', 'M0 12V5Q25 -2 50 5T99 4V12'],
  bottom: ['M0 0H100V5Q75 12 50 5T0 5Z', 'M100 0V5Q75 12 50 5T0 5V0'],
} as const;
const CLOTHS = {
  action: {
    middle: ['M0 0H99L96 50 100 100H0Z', 'M0 0V100M99 0L96 50 100 100', 'M89 0H99L96 50 100 100H90L86 50Z'],
    top: [...HEMS.top, 'M89 6.8L99 4V12H89Z'],
    bottom: [...HEMS.bottom, 'M90 0H100V5L90 7.2Z'],
  },
  experiment: {
    middle: ['M0 0H99L86 50 100 100H0Z', 'M0 0V100M99 0L86 50 100 100', 'M4 0H10V100H4Z'],
    top: [...HEMS.top, 'M4 4L10 2.8V12H4Z'],
    bottom: [...HEMS.bottom, 'M4 0H10V2.8L4 4Z'],
  },
} as const;

export const Cloth = ({ kind }: { kind: keyof typeof CLOTHS }) => (
  <div className="flag-cloth-art" aria-hidden="true">
    {(['middle', 'top', 'bottom'] as const).map((part) => {
      const [body, line, fold] = CLOTHS[kind][part];
      return (
        <svg key={part} viewBox={`0 0 100 ${part === 'middle' ? 100 : 12}`} preserveAspectRatio="none">
          <path className="flag-cloth-body" d={body} />
          <path className="flag-cloth-fold" d={fold} />
          <path className="flag-cloth-line" d={line} vectorEffect="non-scaling-stroke" />
        </svg>
      );
    })}
  </div>
);

export const Roll = () => (
  <svg className="flag-roll" viewBox="0 0 30 92" aria-hidden="true">
    <path className="flag-cloth-body" d="M8 4L22 2 26 24 23 48 26 74 18 90 7 86 5 60 8 34 4 16Z" />
    <path className="flag-roll-tie" d="M6 28L25 24M5 62L25 58" />
    <path className="flag-roll-crease" d="M14 6L13 24M15 34L14 56M16 66L15 84" />
  </svg>
);

/** The snow heaped at a pole's foot, and the pole's shadow. */
export const Mound = () => (
  <svg className="flag-mound" viewBox="0 0 96 30" aria-hidden="true">
    <path className="flag-shadow" d="M20 13L94 28 98 23 26 8Z" />
    <path className="summit-inked" d="M1 16L9 6 19 3 31 5 41 16Z" fill={PALETTE.snow} />
  </svg>
);

/** The island's stone lantern, seen from the side: foot, stem, lit house with its bars, and a wide roof. */
export const Lantern = () => (
  <svg className="flag-lantern" viewBox="-30 -118 60 118" aria-hidden="true">
    <g className="summit-inked">
      <path d="M-24 0L-19 -17H19L24 0Z" fill={PALETTE.rock} />
      <path d="M-12 -17L-9 -48H9L12 -17Z" fill={PALETTE.rock} />
      <path d="M-22 -58L-16 -48H16L22 -58Z" fill={PALETTE.rock} />
      <path d="M-15 -86H15V-58H-15Z" fill={PALETTE.flame} />
      <path d="M-5 -86V-58M5 -86V-58" />
      <path d="M-29 -86L-6 -108H6L29 -86Z" fill={PALETTE.rock} />
      <path d="M-5 -108L0 -116 5 -108Z" fill={PALETTE.rock} />
    </g>
  </svg>
);

/** The kind buttons' pictures, one per kind and shaped like what each plants. */
export const KIND_ART: Readonly<Record<OutcomeKind, ReactNode>> = {
  action: <Mini d="M4 3H16V11H4Z" fill={PALETTE.flag} pole />,
  experiment: <Mini d="M4 3H16L13 7 16 11H4Z" fill={PALETTE.candyTeal} pole />,
  insight: <Mini d="M5 9H13V14H5ZM2 9L6 4H12L16 9ZM6 14L4 19H14L12 14Z" fill={PALETTE.flame} />,
};
function Mini({ d, fill, pole = false }: { d: string; fill: string; pole?: boolean }) {
  return (
    <svg viewBox="0 0 18 21" aria-hidden="true">
      {pole && <path d="M3 19V2" />}
      <path d={d} fill={fill} />
    </svg>
  );
}

export const Beacon = () => (
  <div className="summit-beacon" aria-hidden="true">
    <svg viewBox="0 0 96 134">
      <g className="summit-flame">
        <path className="summit-flicker summit-inked" d="M48 -14L64 18 74 34 66 58H30L22 32 36 16Z" fill={PALETTE.ember} />
        <path className="summit-flicker" d="M48 14L58 34 61 46 56 58H39L36 42 44 32Z" fill={PALETTE.candyYellow} />
      </g>
      <path className="summit-beacon-log" d="M26 52L70 60M28 61L68 51" />
      <path className="summit-beacon-bark" d="M26 52L70 60M28 61L68 51" />
      <g className="summit-inked" fill={PALETTE.rock}>
        <path d="M18 60H78L70 76H27Z" />
        <path d="M28 76H69L77 98H20Z" />
        <path d="M20 98H77L90 130H5Z" />
      </g>
      <path className="summit-beacon-shade" d="M55 76H69L77 98H62ZM62 98H77L90 130H70Z" />
    </svg>
  </div>
);

const CREW = [PALETTE.candyPink, PALETTE.candyPurple, PALETTE.candyTeal, PALETTE.candyOrange, PALETTE.candyYellow];

/** Five house-heads who stand for no one: the same for everybody, whoever is in the room. */
export const Crew = () => (
  <div className="summit-crew" aria-hidden="true">
    {CREW.map((coat) => (
      <svg key={coat} className="summit-inked" viewBox="0 0 46 62">
        <path d="M14 38H32L36 58H27V52H19V58H10Z" fill={coat} />
        <path d="M31 5H37V17H31Z" fill={PALETTE.path} />
        <path d="M7 20H39V40H7Z" fill={coat} />
        <path d="M2 22L23 4 44 22Z" fill={PALETTE.trunk} />
        <path d="M13 26H20V34H13ZM26 26H33V34H26Z" fill={PALETTE.card} />
      </svg>
    ))}
  </div>
);

/** `turns` goes up when the next facilitator changes, which swings the needle round. */
export const Compass = ({ turns }: { turns: number }) => (
  <svg className="summit-compass summit-inked" viewBox="0 0 74 78" aria-hidden="true">
    <path d="M8 24H66V66L52 76H22L8 66Z" fill={PALETTE.rock} />
    <ellipse cx="37" cy="22" rx="31" ry="15" fill={PALETTE.path} />
    <g transform="translate(0 11) scale(1 .5)">
      <g className="summit-needle" style={{ transform: `rotate(${turns * 760 - 35}deg)` }}>
        <path d="M37 -2L43 22H31Z" fill={PALETTE.ember} />
        <path d="M37 46L43 22H31Z" fill={PALETTE.snow} />
      </g>
    </g>
  </svg>
);

const SPARKS = Array.from({ length: 14 }, (_, k) => {
  const a = (k / 14) * Math.PI * 2;
  const reach = k % 2 ? 105 : 70;
  return { x: Math.cos(a) * reach, y: Math.sin(a) * reach, size: k % 2 ? 12 : 16 };
});
const BURSTS = [
  { left: '14%', top: 120, colour: PALETTE.candyYellow },
  { left: '86%', top: 100, colour: PALETTE.candyPink },
  { left: '50%', top: 235, colour: PALETTE.candyMint },
];

/** Three slow bursts. summit.css starts them over half a second apart, so no second holds more than two. */
export const Fireworks = () => (
  <div className="summit-fireworks" aria-hidden="true">
    {BURSTS.map((b, i) => (
      <div key={i} style={{ left: b.left, top: b.top, '--burst': i, '--spark': b.colour } as CSSProperties}>
        {SPARKS.map((s, k) => (
          <span key={k} style={{ width: s.size, height: s.size, '--x': `${s.x}px`, '--y': `${s.y}px` } as CSSProperties} />
        ))}
      </div>
    ))}
  </div>
);

/** The cloud the notes roll out from, as the island's does. */
export const PrintCloud = () => (
  <svg className="summit-print-cloud summit-inked" viewBox="0 0 230 78" aria-hidden="true">
    <path d="M6 52L22 26 60 20 84 4 132 6 156 20 196 22 224 50 208 70 24 70Z" fill={PALETTE.snow} />
    <path d="M34 60H196" strokeWidth="7" />
    <path d="M100 30V37M130 30V37M106 44Q115 52 124 44" fill="none" />
  </svg>
);
