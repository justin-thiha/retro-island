import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type RefObject } from 'react';
import { useRetro } from '../app/store';
import type { Histogram, MoodView } from '../retro/project';
import { can, LIMITS } from '../retro/rules';
import { MOODS, type Mood } from '../retro/types';
import { LOOK, PALETTE } from '../world/look/palette';
import { blaze, drawnLogs, flying, nextFire, pile, stacks, startOf, type Fire } from './campfire';
import { MOOD_INFO } from './moods';
import { HealthCheck } from './health/HealthCheck';
import { flyFrom, type Point } from './scene/fly';
import { Scene } from './scene/Scene';

/** How the fire burns when the check closed with too few moods and this client never saw the count. */
const NEUTRAL_BLAZE = 0.5;
const DRAG_START_PX = 8;

const FACE_MOUTHS: Readonly<Record<Mood, string>> = {
  0: 'M15 33Q27 20 39 33',
  1: 'M17 29H37',
  2: 'M17 28Q27 31 37 28',
  3: 'M16 26Q27 36 38 26',
  4: 'M14 24Q27 44 40 24Z',
};

const STONES = Array.from({ length: 9 }, (_, i) => {
  const a = (i / 8) * Math.PI;
  const x = -Math.cos(a) * 112;
  const y = -28 + Math.sin(a) * 26;
  return `M${x - 19} ${y + 12}L${x - 13} ${y - 10} ${x + 9} ${y - 14} ${x + 20} ${y + 10}Z`;
}).join('');

const DUSK = (
  <>
    <defs>
      <linearGradient id="campfire-sky" x2="0" y2="1">
        <stop style={{ stopColor: `color-mix(in srgb, ${LOOK.sky.golden.top} 50%, ${PALETTE.cave})` }} />
        <stop offset="1" stopColor={LOOK.sky.golden.horizon} />
      </linearGradient>
    </defs>
    <path d="M0 0H1400V640H0Z" fill="url(#campfire-sky)" />
    <path
      d="M0 330L190 220 330 310 520 235 660 330 860 250 1030 320 1210 210 1400 320V640H0Z"
      style={{ fill: `color-mix(in srgb, ${PALETTE.cliff} 52%, ${PALETTE.cave})` }}
    />
    <path d="M0 385L250 350 600 375 980 345 1400 385V640H0Z" fill={PALETTE.foliageDark} />
    <path d="M0 440L420 395 980 395 1400 440V640H0Z" fill={PALETTE.wetSand} />
  </>
);

function Log() {
  return (
    <svg viewBox="-34 -12 68 24">
      <rect className="campfire-bark" x="-32" y="-10" width="64" height="20" rx="9" />
      <ellipse cx="25" rx="6" ry="9" fill={PALETTE.path} />
    </svg>
  );
}

function MoodFace({ mood }: { mood: Mood }) {
  return (
    <>
      <svg viewBox="0 0 54 42" aria-hidden="true">
        <path d="M18 14v3M36 14v3" />
        <path d={FACE_MOUTHS[mood]} />
      </svg>
      {MOOD_INFO[mood].label}
    </>
  );
}

const Stacks = ({ histogram }: { histogram: Histogram }) => (
  <ul className="campfire-stacks" data-mood-histogram={histogram.join(',')} aria-label="Team mood">
    {MOODS.map((m) => (
      <li key={m}>
        <b>{histogram[m]}</b> {MOOD_INFO[m].label}
      </li>
    ))}
  </ul>
);

/** The fire itself. `tossedFrom` is where this client last let go of a log, in px from the stage's bottom centre. */
function Campfire({ fire, level, histogram, stage, tossedFrom }: {
  fire: Fire;
  level: number;
  histogram: Histogram | null;
  stage: RefObject<HTMLDivElement | null>;
  tossedFrom: RefObject<Point | null>;
}) {
  const logs = useRef<(HTMLSpanElement | null)[]>([]);
  const shown = useRef(fire);
  useLayoutEffect(() => {
    const was = shown.current;
    shown.current = fire;
    for (const slot of flying(was, fire)) {
      const el = logs.current[slot];
      if (el) flyFrom(el, startOf(fire, slot, tossedFrom.current));
    }
  }, [fire, tossedFrom]);

  const sorted = histogram && stacks(histogram);
  const burning = sorted ? 0 : level;
  const place = (slot: number): CSSProperties => {
    const mood = sorted?.[slot];
    if (mood === undefined) {
      const { x, y, tilt } = pile(slot);
      return { '--x': `${x}px`, '--y': `${y}px`, '--tilt': `${tilt}deg` } as CSSProperties;
    }
    const row = sorted!.slice(0, slot).filter((m) => m === mood).length;
    return { '--column': mood - 2, '--row': row, '--slot': slot, '--bark': MOOD_INFO[mood].colour } as CSSProperties;
  };

  return (
    <div
      ref={stage}
      className={`campfire-stage${sorted ? ' sorted' : ''}${burning > 0 ? ' lit' : ''}`}
      style={{ '--blaze': burning, '--tallest': Math.max(1, ...(histogram ?? [])) } as CSSProperties}
    >
      <div className="campfire-art" aria-hidden="true">
        <svg className="campfire-glow" viewBox="-300 -62 600 124">
          <ellipse rx="300" ry="62" fill={PALETTE.candyYellow} />
        </svg>
        <svg className="campfire-flame" viewBox="-76 -190 152 190" preserveAspectRatio="xMidYMax">
          <path d="M0 -190L38 -105 75 -75 62 0H-62L-75 -75 -35 -100Z" fill={PALETTE.ember} />
          <path d="M3 -125L28 -70 45 -50 35 0H-35L-45 -55 -18 -73Z" fill={PALETTE.candyYellow} />
        </svg>
        {Array.from({ length: drawnLogs(fire) }, (_, slot) => (
          <span key={slot} ref={(el) => void (logs.current[slot] = el)} className="campfire-log" data-campfire-log style={place(slot)}>
            <Log />
          </span>
        ))}
        <svg className="campfire-stones" viewBox="-136 -60 272 72">
          <path d={STONES} fill={PALETTE.rock} />
        </svg>
      </div>
      {histogram && <Stacks histogram={histogram} />}
    </div>
  );
}

interface Drag {
  readonly pointer: number;
  readonly mood: Mood;
  readonly from: Point;
  readonly dx: number;
  readonly dy: number;
  /** False until the pointer has moved far enough to tell a drag from a press. */
  readonly moving: boolean;
}

const overScene = (x: number, y: number) => {
  const under = document.elementFromPoint(x, y);
  return !!under?.closest('.scene') && !under.closest('.scene-tray');
};

/** Five real buttons. Dragging one onto the scene is a second way to press it, for a mouse or a finger. */
function MoodButtons({ mine, allowed, onToss }: { mine: Mood | null; allowed: boolean; onToss: (mood: Mood, at: Point) => void }) {
  const [drag, setDrag] = useState<Drag | null>(null);
  // The browser sends the captured button a click after a drag too. A keyboard click has detail 0 and always counts.
  const dragged = useRef(false);

  const move = (e: PointerEvent<HTMLButtonElement>) => {
    if (drag?.pointer !== e.pointerId) return;
    const dx = e.clientX - drag.from.x;
    const dy = e.clientY - drag.from.y;
    setDrag({ ...drag, dx, dy, moving: drag.moving || Math.hypot(dx, dy) >= DRAG_START_PX });
  };
  const drop = (e: PointerEvent<HTMLButtonElement>) => {
    if (drag?.pointer !== e.pointerId) return;
    // Measured here, not read from the last render: a fast flick can end before its moves are drawn.
    const moved = drag.moving || Math.hypot(e.clientX - drag.from.x, e.clientY - drag.from.y) >= DRAG_START_PX;
    const box = e.currentTarget.getBoundingClientRect();
    const onButton = e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom;
    // A shaky press that ends on its own button is still a press, so its click counts.
    dragged.current = moved && !onButton;
    if (dragged.current && allowed && overScene(e.clientX, e.clientY)) onToss(drag.mood, { x: e.clientX, y: e.clientY });
    setDrag(null);
  };
  const cancel = (e: PointerEvent<HTMLButtonElement>) => {
    if (drag?.pointer === e.pointerId) setDrag(null);
  };

  return (
    <div className="campfire-moods" role="group" aria-label="Your mood">
      {MOODS.map((m) => (
        <button
          key={m}
          type="button"
          className="campfire-mood"
          data-mood={m}
          aria-pressed={mine === m}
          disabled={!allowed}
          style={{ background: MOOD_INFO[m].colour }}
          onPointerDown={(e) => {
            dragged.current = false;
            if (!e.isPrimary || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            setDrag({ pointer: e.pointerId, mood: m, from: { x: e.clientX, y: e.clientY }, dx: 0, dy: 0, moving: false });
          }}
          onPointerMove={move}
          onPointerUp={drop}
          onPointerCancel={cancel}
          onLostPointerCapture={cancel}
          onClick={(e) => {
            if (e.detail > 0 && dragged.current) return;
            const box = e.currentTarget.getBoundingClientRect();
            onToss(m, { x: box.left + box.width / 2, y: box.top + box.height / 2 });
          }}
        >
          <MoodFace mood={m} />
          {allowed && drag?.moving && drag.mood === m && (
            <span
              className="campfire-mood campfire-carried"
              aria-hidden="true"
              style={{ background: MOOD_INFO[m].colour, transform: `translate(${drag.dx}px, ${drag.dy}px) rotate(${Math.max(-14, Math.min(14, drag.dx / 12))}deg)` }}
            >
              <MoodFace mood={m} />
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

const HEADING = {
  open: 'How did the last stretch feel? Toss a log on.',
  sorted: 'How the crew felt',
  private: 'How did the last stretch feel?',
} as const;

function Count({ mood, everyone }: { mood: MoodView; everyone: number }) {
  if (mood.kind === 'closed') {
    return mood.histogram ? (
      <>{mood.histogram.reduce((a, b) => a + b, 0)} logs, sorted by mood. Still nobody's name on any of them.</>
    ) : (
      <>Fewer than {LIMITS.moodHistogramMin} people logged a mood, so the fire keeps it private.</>
    );
  }
  if (blaze(mood.logged, everyone) < 1) {
    return (
      <>
        <b>
          {mood.logged} of {everyone}
        </b>{' '}
        {everyone === 1 ? 'log' : 'logs'} on the fire. Nobody sees which is whose.
      </>
    );
  }
  return (
    <>
      <b>Full blaze! Everyone is in.</b>{' '}
      {mood.logged >= LIMITS.moodHistogramMin
        ? 'Colours show when the facilitator closes the check.'
        : `Colours only show with ${LIMITS.moodHistogramMin} logs or more.`}
    </>
  );
}

function MoodCheck() {
  const mood = useRetro((s) => s.view.mood);
  // The command bar's moods pulse counts against the same number (runsheet.ts).
  const everyone = useRetro((s) => s.view.players.length);
  const allowed = useRetro((s) => can(s.view, 'mood/log').ok) && mood.kind === 'open';
  const seen = useRetro((s) => s.moodsSeen);
  const dispatch = useRetro((s) => s.dispatch);
  const stage = useRef<HTMLDivElement>(null);
  const tossedFrom = useRef<Point | null>(null);

  const [was, setFire] = useState(() => nextFire(null, mood, seen));
  const fire = nextFire(was, mood, seen);
  if (fire !== was) setFire(fire);

  const histogram = mood.kind === 'closed' ? mood.histogram : null;
  const toss = (m: Mood, at: Point) => {
    const box = stage.current?.getBoundingClientRect();
    if (box) tossedFrom.current = { x: at.x - (box.left + box.width / 2), y: at.y - box.bottom };
    void dispatch({ type: 'mood/log', mood: m });
  };

  return (
    <>
      <Campfire
        fire={fire}
        level={fire.logged === null ? NEUTRAL_BLAZE : blaze(fire.logged, everyone)}
        histogram={histogram}
        stage={stage}
        tossedFrom={tossedFrom}
      />
      <section className="scene-tray" aria-label="Mood check">
        <h3>{HEADING[mood.kind === 'open' ? 'open' : histogram ? 'sorted' : 'private']}</h3>
        <p
          className="campfire-count"
          role="status"
          data-mood-count={mood.kind === 'open' ? mood.logged : undefined}
          data-mood-histogram={mood.kind === 'closed' && !histogram ? '' : undefined}
        >
          <Count mood={mood} everyone={everyone} />
        </p>
        <MoodButtons mine={mood.mine} allowed={allowed} onToss={toss} />
      </section>
    </>
  );
}

/** The context phase as one campfire scene (art/context/lab.html, concept A). Tossing a log on is the mood check. */
export function ContextPanel() {
  const purpose = useRetro((s) => s.view.purpose);
  const icebreaker = useRetro((s) => s.view.icebreaker);
  return (
    <Scene backdrop={DUSK}>
      <div className="campfire-signs">
        <section className="scene-sign" aria-label="Purpose">
          <h3>Why we are here</h3>
          <p data-context-purpose className={purpose ? undefined : 'placeholder'}>
            {purpose || 'The facilitator has not set a purpose yet.'}
          </p>
        </section>
        <section className="scene-sign campfire-ask" aria-label="Icebreaker">
          <h3>Icebreaker</h3>
          <p data-context-icebreaker className={icebreaker ? undefined : 'placeholder'}>
            {icebreaker || 'The facilitator has not set an icebreaker yet.'}
          </p>
        </section>
      </div>
      <MoodCheck />
      <HealthCheck />
    </Scene>
  );
}
