import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useRetro } from '../../../app/store';
import type { PublicCard } from '../../../retro/project';
import { LIMITS } from '../../../retro/rules';
import type { ThemeId } from '../../../retro/types';
import { LOOK, PALETTE, roleOf } from '../../../world/look/palette';
import { isletScale, type ClusterGroups } from './cluster';

const MOST_BLOCKS = 12;

const SHAPES = [
  { land: 'M12 66L34 50 78 43 140 42 188 50 208 66 184 78 112 83 40 78Z', tree: PALETTE.candyPink },
  { land: 'M14 64L42 48 96 44 152 43 194 54 206 68 168 80 96 82 32 77Z', tree: PALETTE.candyTeal },
  { land: 'M10 68L28 53 88 42 134 45 180 47 210 64 190 77 128 83 52 80Z', tree: PALETTE.candyOrange },
] as const;

/** From the id, not the position, so a theme that goes does not reshape the others. */
const shapeOf = (id: ThemeId) => SHAPES[[...id].reduce((sum, c) => sum + c.charCodeAt(0), 0) % SHAPES.length]!;

export const countCards = (n: number) => `${n} ${n === 1 ? 'card' : 'cards'}`;

export const SEA = <path d="M0 0H1400V640H0Z" fill={PALETTE.sea} />;

/** The sky, the island on the horizon, the waves and the shallows. It stays put while the islets scroll. */
export function LagoonArt() {
  return (
    <>
      <svg className="cluster-horizon" viewBox="0 0 700 420" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
        <path d="M0 0H700V60H0Z" fill={LOOK.sky.day.horizon} />
        <path d="M0 0H700V18H0Z" style={{ fill: `color-mix(in srgb, ${LOOK.sky.day.top} 36%, ${LOOK.sky.day.horizon})` }} />
        <path className="ink" d="M205 34L262 24 318 6 350 1 384 7 440 23 497 34Z" fill={PALETTE.grassMid} />
        <path d="M318 6L350 1 384 7 366 12 350 8 336 13Z" fill={PALETTE.snow} />
        <path d="M196 34L262 30H440L506 34Z" fill={PALETTE.sand} />
        <path d="M0 33H700V420H0Z" fill={PALETTE.sea} />
        <path
          className="cluster-wave"
          d="M30 60q10-7 20 0t20 0M610 52q10-7 20 0t20 0M222 148q10-7 20 0t20 0M452 160q10-7 20 0t20 0M20 268q10-7 20 0t20 0M236 290q10-7 20 0t20 0M470 272q10-7 20 0t20 0M640 390q10-7 20 0t20 0"
          stroke={LOOK.sky.day.horizon}
        />
      </svg>
      <svg className="cluster-shallows" viewBox="0 335 700 85" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 365Q170 335 350 362T700 350V420H0Z" fill={PALETTE.shallows} />
      </svg>
    </>
  );
}

/** One card on an islet. It drops in, unless it was there when the player first saw the lagoon. */
function Block({ colour, x, y, settled }: { colour: string; x: number; y: number; settled: RefObject<boolean> }) {
  // Dropped once, or every reopened board would replay it.
  const [drops, setDrops] = useState(() => settled.current);
  return (
    <g className={drops ? 'cluster-drop' : undefined} onAnimationEnd={() => setDrops(false)}>
      <rect className="ink" x={x} y={y} width="24" height="16" rx="3" fill={PALETTE.card} />
      <path d={`M${x + 2} ${y + 10.5}h20`} stroke={colour} strokeWidth="4" />
    </g>
  );
}

function IsletArt({ id, cards, settled }: { id: ThemeId; cards: readonly PublicCard[]; settled: RefObject<boolean> }) {
  const format = useRetro((s) => s.view.format);
  const { land, tree } = shapeOf(id);
  const drawn = cards.slice(0, MOST_BLOCKS);
  return (
    <svg viewBox="0 0 220 88" aria-hidden="true">
      <g className="cluster-land" style={{ transform: `scale(${isletScale(cards.length)})` }}>
        <path d={land} fill={PALETTE.shallows} transform="translate(-13 -4) scale(1.12)" />
        <path className="ink" d={land} fill={PALETTE.sand} />
        <path d="M48 64L84 50 148 50 178 63 130 73 80 73Z" fill={PALETTE.grassLow} />
        {cards.length > 1 && (
          <>
            <path className="ink cluster-trunk" d="M176 62V40" />
            <path d="M176 61V40" stroke={PALETTE.trunk} strokeWidth="4" />
            <path className="ink" d="M158 38L162 22 176 14 191 22 195 37 178 45Z" fill={tree} />
          </>
        )}
      </g>
      {drawn.map((c, i) => {
        const row = Math.floor(i / 4);
        const inRow = Math.min(4, drawn.length - row * 4);
        const x = 110 + ((i % 4) - (inRow - 1) / 2) * 25 - 12;
        const y = 49 - row * 16 + (i % 2) * 1.5;
        return <Block key={i} colour={PALETTE[roleOf(format, c.column)]} x={x} y={y} settled={settled} />;
      })}
    </svg>
  );
}

/** Edits locally while focused; commits on Enter or blur, reverts on Escape, follows the view otherwise. */
function ThemeName({ id, name, onEnter, onLeave }: { id: ThemeId; name: string; onEnter: () => void; onLeave: () => void }) {
  const dispatch = useRetro((s) => s.dispatch);
  const [value, setValue] = useState(name);
  const editing = useRef(false);
  // A sign that was only focused must not send its old text back over a teammate's new name.
  const typed = useRef(false);
  const revert = useRef(false);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!editing.current) setValue(name);
  }, [name]);

  // Firefox sends no focusout when a focused element is removed, which would leave the
  // input mode stuck in typing. Blur while the node is still attached.
  useLayoutEffect(() => {
    const el = ref.current;
    return () => {
      if (el && document.activeElement === el) el.blur();
    };
  }, []);

  const commit = () => {
    const t = value.trim();
    const keep = typed.current && !revert.current && t !== '' && t !== name;
    editing.current = false;
    typed.current = false;
    revert.current = false;
    onLeave();
    if (keep) void dispatch({ type: 'theme/rename', theme: id, name: t });
    else setValue(name);
  };

  return (
    // The hidden copy in ::after gives the box its height.
    <span className="cluster-name" data-value={value}>
      <textarea
        ref={ref}
        rows={1}
        aria-label="Theme name"
        maxLength={LIMITS.shortText}
        spellCheck={false}
        value={value}
        data-theme-name=""
        onFocus={() => (editing.current = true)}
        onChange={(e) => {
          typed.current = true;
          setValue(e.target.value.replace(/\n/g, ' '));
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault();
            onEnter();
          } else if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
            // Escape closes the board, which blurs the field; the blur must not commit.
            revert.current = true;
          }
        }}
      />
    </span>
  );
}

export function Islet({ theme, position, isOpen, holding, putLabel, over, settled, onPick, onNameEnter, onNameLeave }: {
  theme: ClusterGroups['themes'][number];
  position: number;
  isOpen: boolean;
  holding: boolean;
  /** Set while the held card can go here. */
  putLabel: string | undefined;
  over: boolean;
  settled: RefObject<boolean>;
  onPick: () => void;
  onNameEnter: () => void;
  onNameLeave: () => void;
}) {
  const { id, name, cards } = theme;
  const count = countCards(cards.length);
  return (
    <li className={over ? 'cluster-islet over' : 'cluster-islet'} data-theme={id}>
      <IsletArt id={id} cards={cards} settled={settled} />
      <button
        type="button"
        className="cluster-hit"
        aria-label={holding ? (putLabel ?? `The card is already in ${name}`) : `Read ${name}, ${count}`}
        aria-pressed={holding ? undefined : isOpen}
        aria-disabled={holding && putLabel === undefined}
        data-theme-open=""
        onClick={onPick}
      />
      {holding && position <= 9 && (
        <span className="cluster-key" aria-hidden="true" data-theme-key={position}>
          {position}
        </span>
      )}
      {!holding && isOpen && (
        <span className="cluster-flag" aria-hidden="true">
          Open
        </span>
      )}
      <div className="cluster-sign">
        <ThemeName id={id} name={name} onEnter={onNameEnter} onLeave={onNameLeave} />
        <span className="cluster-count" data-theme-count={cards.length}>
          {count}
        </span>
      </div>
    </li>
  );
}

export function NewIslet({ holding, offered, over, onPick }: { holding: boolean; offered: boolean; over: boolean; onPick: () => void }) {
  return (
    <li className={over ? 'cluster-islet cluster-new over' : 'cluster-islet cluster-new'} data-theme-new="">
      <svg viewBox="0 0 220 88" aria-hidden="true">
        <path className="ink" d="M50 62L88 52 142 51 172 62 136 72 84 72Z" fill={PALETTE.shallows} strokeDasharray="7 6" />
        <path className="ink cluster-plus" d="M110 30V50M100 40H120" />
      </svg>
      <button type="button" className="cluster-hit" aria-label="New theme" aria-disabled={holding && !offered} onClick={onPick} />
      {holding && (
        <span className="cluster-key" aria-hidden="true">
          N
        </span>
      )}
      <div className="cluster-sign" aria-hidden="true">
        New theme
      </div>
    </li>
  );
}
