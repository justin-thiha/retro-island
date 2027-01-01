// The report's drawings. Colours are palette roles passed as CSS variables (--rr-<role>), set
// once on the report from art/island/look.json, so a palette change there recolours the report.
// All of it is decoration: the words and numbers beside each drawing say the same thing.

import type { ReactNode } from 'react';
import type { PaletteRole } from '../world/look/palette';
import { SHADE, slab } from './stones';

export const role = (r: PaletteRole): string => `var(--rr-${r})`;
const INK = 'var(--rr-ink)';

function Art({ w, h, className, children }: { w: number; h: number; className?: string; children: ReactNode }) {
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} className={className} aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

interface StoneProps {
  readonly x: number;
  readonly y: number;
  readonly rx: number;
  readonly ry: number;
  readonly depth: number;
  readonly seed: number;
  readonly fill: string;
  readonly ink?: number;
}

function Stone({ x, y, rx, ry, depth, seed, fill, ink = 2.5 }: StoneProps) {
  const s = slab(x, y, rx, ry, depth, seed);
  return (
    <>
      <polygon points={s.body} fill={fill} stroke={INK} strokeWidth={ink} strokeLinejoin="round" />
      <polygon points={s.body} fill={INK} opacity={SHADE} />
      <polygon points={s.top} fill={fill} />
    </>
  );
}

/** One shape inked, filled, and shaded where the sun does not reach. */
function Block({ d, shade, fill, ink = 2.5 }: { d: string; shade?: string; fill: string; ink?: number }) {
  return (
    <>
      <path d={d} fill={fill} stroke={INK} strokeWidth={ink} strokeLinejoin="round" />
      {shade !== undefined && <path d={shade} fill={INK} opacity={SHADE} />}
    </>
  );
}

/** A monolith from the meadow on its rock plinth, its foot at (x, y). */
function MonolithShape({ x, y, w, h, fill, seed, ink }: { x: number; y: number; w: number; h: number; fill: string; seed: number; ink?: number }) {
  const r = w * 0.2;
  const l = x - w / 2;
  const side = w * 0.14;
  return (
    <>
      <Stone x={x} y={y} rx={w * 0.72} ry={w * 0.2} depth={w * 0.13} seed={seed} fill={role('rock')} ink={ink} />
      <Block
        d={`M${l} ${y} L${l + w * 0.04} ${y - h + r} Q${l + w * 0.05} ${y - h} ${l + w * 0.05 + r} ${y - h} H${l + w * 0.95 - r} Q${l + w * 0.95} ${y - h} ${l + w * 0.96} ${y - h + r} L${l + w} ${y} Z`}
        shade={`M${l} ${y} L${l + w * 0.04} ${y - h + r} Q${l + w * 0.05} ${y - h} ${l + w * 0.05 + r} ${y - h} Q${l + side} ${y - h + r * 0.4} ${l + side} ${y - h + r * 1.2} V${y} Z`}
        fill={fill}
        ink={ink}
      />
    </>
  );
}

export function Monolith({ paint, seed }: { paint: PaletteRole; seed: number }) {
  return (
    <Art w={120} h={156} className="rr-monolith-art">
      <MonolithShape x={60} y={126} w={84} h={118} fill={role(paint)} seed={seed} />
    </Art>
  );
}

/** A cairn with one stone per person. */
export function MoodCairn({ count, colour, seed }: { count: number; colour: string; seed: number }) {
  const step = 15;
  const h = 36 + step * Math.max(0, count - 1);
  return (
    <Art w={84} h={h} className="rr-cairn">
      {Array.from({ length: count }, (_, i) => (
        <Stone key={i} x={42 + [0, 3, -3, 2, -2][(i + seed) % 5]!} y={h - 24 - i * step} rx={Math.max(20, 34 - i * 1.6)} ry={10} depth={step - 3} seed={seed * 11 + i} fill={colour} />
      ))}
    </Art>
  );
}

/** The bare ground where a cairn would stand. */
export function EmptyCairn() {
  return (
    <Art w={84} h={34} className="rr-cairn">
      <ellipse cx={42} cy={20} rx={30} ry={8} fill="none" stroke={INK} strokeWidth={2} strokeDasharray="5 6" opacity={0.55} />
    </Art>
  );
}

/** One white pebble per vote, as they lie on the ridge. */
export function Pebbles({ count }: { count: number }) {
  return (
    <span className="rr-pebbles" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <Art key={i} w={24} h={20}>
          <Stone x={12} y={8} rx={9.5} ry={6} depth={4} seed={i + 2} fill={role('card')} ink={2} />
        </Art>
      ))}
    </span>
  );
}

/** The rock a theme's tower of cards stands on. */
export function Plinth({ seed }: { seed: number }) {
  return (
    <svg viewBox="0 0 280 44" preserveAspectRatio="none" className="rr-plinth" aria-hidden="true" focusable="false">
      <Stone x={140} y={15} rx={136} ry={12} depth={14} seed={seed} fill={role('rock')} />
    </svg>
  );
}

/** A trail stone with a number on it. */
export function NumberStone({ n }: { n: number }) {
  return (
    <Art w={60} h={52} className="rr-number">
      <Stone x={30} y={21} rx={27} ry={18} depth={8} seed={n + 20} fill={role('path')} />
      <text x={30} y={28} textAnchor="middle">
        {n}
      </text>
    </Art>
  );
}

const pole = (x: number, y: number, h: number) => <Block d={`M${x} ${y} V${y - h} h4 V${y} Z`} fill={role('trunk')} ink={2} />;

export function Flag() {
  return (
    <Art w={44} h={52} className="rr-flag">
      {pole(8, 48, 44)}
      <Block d="M12 6 Q22 2 28 7 T42 7 V25 Q34 29 27 25 T12 25 Z" shade="M22 4 Q25 5 28 7 V25.4 Q25 23.6 22 23.5 Z" fill={role('flag')} ink={2} />
    </Art>
  );
}

/** The notched cloth of an experiment's flag, as it flies at the summit. */
export function ExperimentFlag() {
  return (
    <Art w={44} h={52} className="rr-flag">
      {pole(8, 48, 44)}
      <Block d="M12 5 H42 L34 15 L42 25 H12 Z" fill={role('candyTeal')} ink={2} />
      <path d="M18 5 H22 V25 H18 Z" fill={role('card')} />
    </Art>
  );
}

/** The stone lantern an insight lights at the summit. */
export function Lantern() {
  return (
    <Art w={44} h={52} className="rr-flag">
      <Block d="M12 48 L15 42 H29 L32 48 Z" fill={role('rock')} ink={2} />
      <Block d="M18 42 L19 33 H25 L26 42 Z" fill={role('rock')} ink={2} />
      <Block d="M14 21 H30 V31 H14 Z" fill={role('flame')} ink={2} />
      <path d="M19.5 21 V31 M24.5 21 V31" stroke={role('trunk')} strokeWidth={2} />
      <Block d="M11 30 H33 L30 34 H14 Z" fill={role('rock')} ink={2} />
      <Block d="M4 21 L18 8 V4 H26 V8 L40 21 Z" shade="M4 21 L18 8 V4 H21 L17 21 Z" fill={role('rock')} ink={2} />
    </Art>
  );
}

const ICONS = {
  fire: (
    <>
      {[20, 32, 44].map((x, i) => (
        <Stone key={x} x={x} y={i === 1 ? 46 : 43} rx={9} ry={5} depth={5} seed={i + 1} fill={role('rock')} ink={2} />
      ))}
      <path d="M32 10 Q46 24 42 36 Q38 44 32 44 Q26 44 22 36 Q19 26 27 21 Q29 17 32 10 Z" fill={role('ember')} />
      <path d="M32 23 Q39 31 37 37 Q35 42 32 42 Q28 42 27 37 Q26 31 32 23 Z" fill={role('flame')} />
    </>
  ),
  signs: (
    <>
      {pole(30, 52, 42)}
      <Block d="M16 13 H42 L50 19.5 L42 26 H16 Z" fill={role('card')} ink={2} />
      <Block d="M48 29 H24 L16 35 L24 41 H48 Z" fill={role('card')} ink={2} />
    </>
  ),
  stack: (
    <>
      <MonolithShape x={14} y={46} w={14} h={27} fill={role('wentWell')} seed={1} ink={2} />
      <MonolithShape x={32} y={43} w={15} h={31} fill={role('improve')} seed={2} ink={2} />
      <MonolithShape x={50} y={46} w={14} h={27} fill={role('question')} seed={3} ink={2} />
    </>
  ),
  ridge: (
    <>
      {[[20, 42], [32, 45], [44, 42], [26, 34], [38, 34], [32, 25]].map(([x, y], i) => (
        <Stone key={i} x={x!} y={y!} rx={9} ry={5.5} depth={5} seed={i + 4} fill={role('card')} ink={2} />
      ))}
    </>
  ),
  summit: (
    <>
      <Stone x={24} y={46} rx={17} ry={6} depth={6} seed={2} fill={role('rock')} ink={2} />
      <Stone x={24} y={37} rx={12} ry={5} depth={6} seed={3} fill={role('rock')} ink={2} />
      {pole(36, 46, 40)}
      <Block d="M40 8 Q46 5 50 8 T58 8 V21 Q53 24 49 21 T40 21 Z" fill={role('flag')} ink={2} />
    </>
  ),
  compass: (
    <>
      <Stone x={32} y={26} rx={24} ry={16} depth={14} seed={9} fill={role('rock')} ink={2} />
      <ellipse cx={32} cy={26} rx={17} ry={11} fill={role('card')} stroke={INK} strokeWidth={2} />
      <path d="M22 31 L30 23.5 L34 28.5 Z" fill={role('rock')} />
      <path d="M43 20 L30 23.5 L34 28.5 Z" fill={role('ember')} />
    </>
  ),
} as const satisfies Record<string, ReactNode>;

export type Station = keyof typeof ICONS;

/** The stone that marks a stop on the trail, with what stands there on top of it. */
export function StationStone({ station, seed }: { station: Station; seed: number }) {
  return (
    <Art w={88} h={92} className="rr-station">
      <Stone x={44} y={56} rx={42} ry={25} depth={8} seed={seed} fill={role('path')} ink={3} />
      <g transform="translate(12 4)">{ICONS[station]}</g>
    </Art>
  );
}

/** The torn edge where one band of ground meets the next, as the terrain's triangles cut it. */
export function Ridgeline({ seed }: { seed: number }) {
  const n = 18;
  const tops = Array.from({ length: n + 1 }, (_, i) => `${((i / n) * 1200).toFixed(0)},${i % 2 === 0 ? 34 - ((i * 7 + seed * 5) % 9) : 4 + ((i * 11 + seed * 3) % 15)}`);
  return (
    <svg viewBox="0 0 1200 40" preserveAspectRatio="none" className="rr-ridgeline" aria-hidden="true" focusable="false">
      <polygon points={`0,40 ${tops.join(' ')} 1200,40`} fill="currentColor" />
    </svg>
  );
}

function Tree({ x, y, s, dark }: { x: number; y: number; s: number; dark?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <Block d="M-3 0 V-14 H3 V0 Z" fill={role('trunk')} ink={2.5} />
      <Block d="M-15 -20 L-9 -38 L4 -43 L15 -33 L16 -19 L5 -10 L-9 -11 Z" shade="M-15 -20 L-3 -22 L16 -19 L5 -10 L-9 -11 Z" fill={role(dark === true ? 'foliageDark' : 'foliage')} />
    </g>
  );
}

const PATH = [
  [372, 372, 23], [398, 352, 21], [380, 332, 19], [402, 314, 17], [386, 298, 15], [400, 284, 13.5],
  [388, 271, 12], [398, 252, 10], [390, 238, 9], [398, 224, 8], [391, 196, 7], [396, 180, 6.5], [391, 152, 5.5], [395, 136, 5],
] as const;

/** The whole island from the beach: the retro's route, from the fire to the flags at the top. */
export function Island() {
  return (
    <Art w={780} h={430} className="rr-island">
      <path d="M20 392 Q60 338 190 342 H600 Q730 340 764 394 Q700 424 390 424 Q90 424 20 392 Z" fill={role('shallows')} />
      <path d="M52 384 L96 350 L200 330 H590 L690 348 L734 384 L640 404 L470 400 L392 414 L300 400 L150 404 Z" fill={role('sand')} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
      <path d="M52 384 L150 404 L300 400 L392 414 L470 400 L640 404 L734 384 L640 392 L470 388 L392 400 L300 388 L150 392 Z" fill={role('wetSand')} />
      <path d="M96 362 L150 312 L238 262 L300 190 L350 108 L372 92 H412 L434 110 L486 192 L556 266 L640 316 L694 362 L600 376 L480 366 L392 384 L290 366 L170 378 Z" fill={role('grassMid')} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
      <path d="M392 384 L480 366 L600 376 L694 362 L640 316 L556 266 L520 300 L470 290 L430 330 Z" fill={role('grassHigh')} />
      <path d="M150 312 L238 262 L262 300 L220 340 Z M300 190 L330 250 L290 270 L262 236 Z" fill={role('grassLow')} />
      <path d="M300 190 L322 154 L350 170 L392 156 L434 172 L462 152 L486 192 L500 208 L470 224 L440 212 L394 266 L346 214 L312 226 L286 206 Z" fill={role('cliff')} />
      <path d="M394 266 L440 212 L470 224 L500 208 L462 152 L434 172 L420 200 Z" fill={INK} opacity={0.14} />
      <path d="M318 161 L350 108 L372 92 H412 L434 110 L468 163 L448 176 L434 158 L414 176 L392 154 L372 174 L350 156 L334 176 Z" fill={role('snow')} />
      <path d="M412 92 L434 110 L468 163 L448 176 L434 158 L424 168 Z" fill={INK} opacity={0.12} />
      <path d="M300 190 L350 108 L372 92 H412 L434 110 L486 192" fill="none" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
      {PATH.map(([x, y, r], i) => (
        <Stone key={i} x={x} y={y} rx={r} ry={r * 0.46} depth={r * 0.26} seed={i + 1} fill={role('path')} ink={Math.max(1.2, r * 0.11)} />
      ))}
      <Tree x={246} y={272} s={0.62} dark />
      <Tree x={212} y={294} s={0.75} />
      <Tree x={176} y={326} s={0.95} dark />
      <Tree x={142} y={356} s={1.1} />
      <Tree x={250} y={352} s={1.05} />
      <Tree x={540} y={276} s={0.62} />
      <Tree x={574} y={300} s={0.78} dark />
      <Tree x={618} y={328} s={0.95} />
      <Tree x={656} y={358} s={1.1} dark />
      <MonolithShape x={318} y={318} w={40} h={70} fill={role('wentWell')} seed={1} />
      <MonolithShape x={450} y={300} w={36} h={64} fill={role('improve')} seed={2} />
      <MonolithShape x={510} y={324} w={40} h={70} fill={role('question')} seed={3} />
      <Stone x={366} y={88} rx={11} ry={4} depth={4} seed={2} fill={role('rock')} ink={2} />
      <Stone x={366} y={81} rx={7.5} ry={3} depth={4} seed={3} fill={role('rock')} ink={2} />
      {[386, 402].map((x, i) => (
        <g key={x} transform={`translate(${x} ${92 - i * 2}) scale(0.62)`}>
          {pole(0, 0, 74)}
          <Block d="M4 -72 Q18 -78 28 -72 T50 -72 V-46 Q38 -41 27 -46 T4 -46 Z" fill={role('flag')} />
        </g>
      ))}
      <g transform="translate(436 336) scale(0.95)">{ICONS.fire}</g>
    </Art>
  );
}

export function Cloud({ className }: { className: string }) {
  return (
    <Art w={150} h={64} className={className}>
      <Block d="M10 44 L22 28 L44 24 L60 8 L88 6 L106 20 L128 22 L142 40 L130 54 L96 58 L30 57 Z" shade="M10 44 L48 46 L96 44 L142 40 L130 54 L96 58 L30 57 Z" fill={role('snow')} />
    </Art>
  );
}
