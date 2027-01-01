import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { reducedMotion } from '../../../app/motion';
import type { PreviousAction, PrevId } from '../../../retro/types';
import { LOOK, PALETTE } from '../../../world/look/palette';
import { actionOf, MarkIcon, ownerAndDue, statusLabel, wording, type Action } from './marks';
import { flagged, markChanges, rowBase, trail, walk, type MarkChange, type TrailLayout, type Walk } from './trail';

/** What the scene is laid out for until it has been measured: a board on a wide screen. */
const FIRST_WIDTH = 1360;

export const SKY = <path d="M0 0H1400V640H0Z" fill={LOOK.sky.dawn.top} />;

const px = (n: number) => `${n}px`;

/** Half the width of the summit's flat top. */
const plateau = (width: number) => Math.min(Math.max(width * 0.16, 118), 190);

const Tree = ({ x, y, scale, fill }: { x: number; y: number; scale: number; fill: string }) => (
  <g className="trail-line" transform={`translate(${x} ${y}) scale(${scale})`}>
    <path d="M-5 0V-24H5V0Z" fill={PALETTE.trunk} />
    <path d="M-24-32L-18-54 2-64 22-52 26-32 10-20H-12Z" fill={fill} />
  </g>
);

const GRASS = [PALETTE.grassLow, PALETTE.grassMid, PALETTE.grassHigh];

/** The mountain and one grass terrace per row, back to front. */
function Land({ layout }: { layout: TrailLayout }) {
  const { width: W, height: H, rows, pitch, phone, summit } = layout;
  const { x: mid, y: top } = summit;
  const flat = plateau(W);
  const foot = rowBase(layout, rows - 1) - pitch * 0.62 + 30;
  return (
    <>
      <path className="trail-line" fill={PALETTE.cliff} d={`M${mid - W * 0.5} ${foot}L${mid - W * 0.33} ${top + 84} ${mid - flat} ${top} ${mid + flat} ${top} ${mid + W * 0.31} ${top + 74} ${mid + W * 0.5} ${foot}Z`} />
      <path className="trail-shade" d={`M${mid - flat * 0.35} ${top}L${mid - flat * 0.7} ${foot}H${mid + flat * 0.1}Z`} />
      <path
        className="trail-line"
        fill={PALETTE.snow}
        d={`M${mid - flat} ${top}H${mid + flat}L${mid + flat + 18} ${top + 20} ${mid + flat * 0.6} ${top + 13} ${mid + flat * 0.2} ${top + 26} ${mid - flat * 0.3} ${top + 13} ${mid - flat * 0.7} ${top + 25} ${mid - flat - 18} ${top + 19}Z`}
      />
      {Array.from({ length: rows }, (_, k) => {
        const row = rows - 1 - k;
        const y = rowBase(layout, row) - pitch * 0.5;
        const edge = [0, 0.12, 0.27, 0.41, 0.58, 0.72, 0.87, 1].map((f, i) => `${f * W} ${y + (((i * (row + 2)) % 3) - 1) * 9}`).join('L');
        return (
          <g key={row}>
            <path className="trail-line" fill={GRASS[row % GRASS.length]} d={`M-9 ${y}L${edge}L${W + 9} ${y}V${H + 9}H-9Z`} />
            {k === 0 && (
              <>
                <Tree x={W * 0.045} y={y + 10} fill={PALETTE.candyPink} scale={phone ? 0.55 : 0.8} />
                <Tree x={W * 0.95} y={y + 8} fill={PALETTE.candyTeal} scale={phone ? 0.6 : 0.85} />
                <Tree x={W * 0.89} y={y + 4} fill={PALETTE.candyYellow} scale={phone ? 0.45 : 0.6} />
              </>
            )}
            {[0.2, 0.48, 0.83].map((f, i) => (
              <path key={f} d={`M${f * W - 60} ${y + 38 + i * 9}l50-15 64 11-28 19Z`} fill={PALETTE.alpine} opacity="0.5" />
            ))}
          </g>
        );
      })}
    </>
  );
}

/** Stones light up along each stretch as the post it leads to is marked; the last stretch waits for them all. */
function Stones({ path, previous }: { path: Walk; previous: readonly PreviousAction[] }) {
  const all = previous.every((p) => p.status.kind !== 'open');
  return path.stones.map(({ x, y, scale: z, leg }, i) => (
    <path
      key={i}
      className="trail-stone"
      data-lit={leg === null ? all : previous[leg]!.status.kind !== 'open'}
      strokeWidth={2.5 * z}
      d={`M${x - 13 * z} ${y + 2 * z}L${x - 8 * z} ${y - 5 * z} ${x + 7 * z} ${y - 6 * z} ${x + 14 * z} ${y} ${x + 8 * z} ${y + 6 * z} ${x - 9 * z} ${y + 6 * z}Z`}
    />
  ));
}

const Walker = ({ at }: { at: { readonly x: number; readonly y: number } }) => (
  <svg className="trail-walker" viewBox="0 0 38 42" aria-hidden="true" style={{ transform: `translate(${at.x}px, ${at.y}px)` }}>
    <g className="trail-walker-body">
      <path d="M11 33v7M27 33v7" strokeWidth="5" strokeLinecap="round" />
      <path d="M6 17H32V34H6Z" fill={PALETTE.candyPurple} />
      <path d="M2 19L19 4 36 19Z" fill={PALETTE.candyPink} />
    </g>
    <circle cx="14" cy="25" r="2.6" />
    <circle cx="24" cy="25" r="2.6" />
  </svg>
);

const NOTHING: readonly MarkChange[] = [];

/** The scene: the trail, a numbered post per action, and the draft flags at the summit. */
export function TrailScene({ previous, selected, hint, tray, editing, onSelect }: {
  previous: readonly PreviousAction[];
  selected: PrevId;
  /** The button under the pointer, which the selected post leans towards. */
  hint: Action | null;
  tray: RefObject<HTMLElement | null>;
  /** The selected post's re-scope form is open, which makes the tray taller. */
  editing: boolean;
  onSelect: (id: PrevId) => void;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const [{ width, shown }, setSize] = useState({ width: FIRST_WIDTH, shown: false });
  // Marks to play once, never on a remount: a mark made while the board is hidden is simply in place when it opens.
  const [playing, setPlaying] = useState(NOTHING);
  const [was, setWas] = useState(previous);
  if (previous !== was) {
    setWas(previous);
    const changes = markChanges(was, previous);
    if (changes.length > 0) {
      const kept = playing.filter((c) => !changes.some((n) => n.id === c.id));
      setPlaying(shown && !reducedMotion() ? [...kept, ...changes] : NOTHING);
    }
  }
  const played = (id: PrevId, part: 'fell' | 'raised' | 'swapped') => setPlaying((now) => now.map((c) => (c.id === id ? { ...c, [part]: false } : c)));
  const plays = (id: PrevId, part: 'fell' | 'raised' | 'swapped') => playing.some((c) => c.id === id && c[part]);

  useEffect(() => {
    const seen = new ResizeObserver(([entry]) => {
      const now = Math.round(entry!.contentRect.width);
      setPlaying(NOTHING);
      setSize((s) => (now === 0 ? { ...s, shown: false } : { width: now, shown: true }));
    });
    seen.observe(stage.current!);
    return () => seen.disconnect();
  }, []);

  // The scene follows the selection while the tray is pinned over it. On a phone the two scroll as one, and that would take the mark buttons away.
  useEffect(() => {
    if (!shown || !tray.current || getComputedStyle(tray.current).position !== 'sticky') return;
    stage.current!.querySelector('[data-signpost][aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [selected, shown, width, editing, tray]);

  const count = previous.length;
  const layout = useMemo(() => trail(count, width), [count, width]);
  const path = useMemo(() => walk(layout), [layout]);
  const { spots, summit, postWidth, postHeight, phone, height } = layout;

  const marked = previous.filter((p) => p.status.kind !== 'open').length;
  const flags = previous.flatMap((p, i) => (flagged(p) ? [{ id: p.id, number: i + 1, at: path.at[i]! }] : []));
  const flagGap = Math.min(40, (plateau(width) * 2 - 24) / Math.max(flags.length, 1));
  const here = spots[previous.findIndex((p) => p.id === selected)]!;

  const step = (e: KeyboardEvent<HTMLDivElement>) => {
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (by === undefined || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    const next = (previous.findIndex((p) => p.id === selected) + by + count) % count;
    onSelect(previous[next]!.id);
    e.currentTarget.querySelectorAll<HTMLElement>('[data-signpost]')[next]!.focus();
  };

  return (
    <div className="trail-room">
      <div ref={stage} className="trail" style={{ height, '--post-height': px(postHeight), '--walk': `path("${path.d}")` } as CSSProperties}>
        <svg className="trail-land" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
          <defs>
            <linearGradient id="trail-sky" x2="0" y2="1">
              <stop stopColor={LOOK.sky.dawn.top} />
              <stop offset="0.6" stopColor={LOOK.sky.dawn.horizon} />
            </linearGradient>
          </defs>
          <path d={`M0 0H${width}V${height}H0Z`} fill="url(#trail-sky)" />
          <g className="trail-sun" style={{ transform: `translateY(${(1 - marked / count) * 110}px)` }}>
            <circle cx={width * 0.8} cy="80" r="62" fill={LOOK.sky.day.sun} opacity="0.45" />
            <circle cx={width * 0.8} cy="80" r="38" fill={PALETTE.candyYellow} />
          </g>
          <path d={`M0 158H${width}V${height}H0Z`} fill={PALETTE.sea} />
          <path d={`M0 170H${width}`} stroke={PALETTE.shallows} strokeWidth="5" />
          <Land layout={layout} />
          <Stones path={path} previous={previous} />
        </svg>
        <p className="trail-summit" style={{ left: summit.x, top: summit.y + 34 }}>
          {flags.length === 0 ? 'Summit' : `${flags.length} draft flag${flags.length > 1 ? 's' : ''} for Agree actions`}
        </p>
        {/* Keyed by width: a new size puts everything in place rather than sliding it there. */}
        <div key={`flags-${width}`} aria-hidden="true">
          {flags.map(({ id, number }, i) => (
            <div
              key={id}
              className="trail-flag"
              data-signpost-flag={id}
              data-new={plays(id, 'raised') || undefined}
              onAnimationEnd={() => played(id, 'raised')}
              style={{ transform: `translate(${summit.x + (i - (flags.length - 1) / 2) * flagGap - 12}px, ${summit.y + 2}px)` }}
            >
              <svg viewBox="0 0 34 56" width="34" height="56">
                <path className="trail-flag-edge" d="M6 55V3" />
                <path className="trail-flag-pole" d="M6 55V4" />
                <path className="trail-flag-cloth" d="M8 5H37L32 16 37 27H8Z" />
                <text x="20" y="22">
                  {number}
                </text>
              </svg>
            </div>
          ))}
        </div>
        <div role="group" aria-label="Signposts from last retro" onKeyDown={step}>
          {previous.map((p, i) => (
            <Post
              key={p.id}
              prev={p}
              number={i + 1}
              current={p.id === selected}
              hint={p.id === selected && p.status.kind === 'open' ? hint : null}
              swapping={plays(p.id, 'swapped')}
              onSwapped={() => played(p.id, 'swapped')}
              onSelect={() => onSelect(p.id)}
              style={
                {
                  left: spots[i]!.x - postWidth / 2,
                  top: spots[i]!.y - postHeight,
                  width: postWidth,
                  '--fall': spots[i]!.x > width * 0.7 ? '-86deg' : '86deg',
                } as CSSProperties
              }
            />
          ))}
        </div>
        <div aria-hidden="true">
          {previous.map((p, i) => plays(p.id, 'fell') && <div key={p.id} className="trail-dust" style={{ left: spots[i]!.x, top: spots[i]!.y }} onAnimationEnd={() => played(p.id, 'fell')} />)}
          {flags.map(
            ({ id, number, at }) =>
              plays(id, 'raised') && (
                <div key={id} className="trail-ghost" style={{ '--from': `${at * 100}%` } as CSSProperties}>
                  <span>{number}</span>
                </div>
              ),
          )}
        </div>
        <Walker key={`walker-${width}`} at={{ x: here.x + Math.min(postWidth * 0.36, 56), y: here.y + (phone ? 32 : 26) }} />
      </div>
    </div>
  );
}

function Post({ prev, number, current, hint, swapping, onSwapped, onSelect, style }: {
  prev: PreviousAction;
  number: number;
  current: boolean;
  hint: Action | null;
  swapping: boolean;
  onSwapped: () => void;
  onSelect: () => void;
  style: CSSProperties;
}): ReactNode {
  return (
    <button
      type="button"
      className="trail-post"
      data-signpost={prev.id}
      data-signpost-status={prev.status.kind}
      data-hint={hint ?? undefined}
      aria-current={current}
      aria-label={`Signpost ${number}: ${wording(prev)}. ${ownerAndDue(prev)}. ${statusLabel(prev)}.`}
      onClick={onSelect}
      style={style}
    >
      <span className="trail-pole" />
      <span className="trail-plank" data-swap={swapping || undefined} onAnimationEnd={onSwapped}>
        <span className="trail-words">
          <b>{number}</b>&nbsp; {wording(prev)}
        </span>
        <span className="trail-mark">
          <b>{number}</b> <MarkIcon action={actionOf(prev.status)} />
          <span>{statusLabel(prev)}</span>
        </span>
      </span>
    </button>
  );
}
