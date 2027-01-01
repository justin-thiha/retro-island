import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { useClientStore } from '../../../app/clientStore';
import { boardOpen } from '../../../app/inputMode';
import { reducedMotion } from '../../../app/motion';
import { useRetro } from '../../../app/store';
import type { PlayerView } from '../../../retro/project';
import type { ThemeId } from '../../../retro/types';
import { flyFrom, type Point } from '../../scene/fly';
import { Scene } from '../../scene/Scene';
import { RIDGE, Wall, type Frame } from './art';
import { HandTray, Plinths, stackCopy } from './Casting';
import { Ranking, RuleTray, TopicStage } from './Ranking';
import { mineOn, nextWall, plinthColumns } from './vote';
import './vote.css';

/** The freeze, the break, the pebbles and the tallies (vote.css) are all over by now. */
const BREAK_MS = 1700;

const NO_FRAME: Frame = { width: 0, height: 0, top: 0 };

/** The field's size, kept from the last time it was on screen. Measured before paint, so it opens laid out. */
function useFrame(field: RefObject<HTMLDivElement | null>, signs: RefObject<HTMLDivElement | null>): Frame {
  const [frame, setFrame] = useState(NO_FRAME);
  const measure = useRef(() => {
    const el = field.current;
    if (!el || el.offsetWidth === 0) return;
    const next: Frame = { width: el.offsetWidth, height: el.offsetHeight, top: Math.round((signs.current?.offsetHeight ?? 0) * 0.55) + 16 };
    setFrame((was) => (was.width === next.width && was.height === next.height && was.top === next.top ? was : next));
  });
  useLayoutEffect(() => measure.current());
  useEffect(() => {
    const seen = new ResizeObserver(() => measure.current());
    if (field.current) seen.observe(field.current);
    return () => seen.disconnect();
  }, [field]);
  return frame;
}

const themeOf = (el: Element) => (el.getAttribute('data-vote-theme') ?? el.getAttribute('data-rank-theme')) as ThemeId;

/** Slides every plinth to its new place, and brings a new topic up, when `moment` changes while the scene is watched. */
function useSlides(field: RefObject<HTMLDivElement | null>, moment: string, watched: boolean): void {
  const last = useRef<{ moment: string; spots: Map<ThemeId, Point> }>({ moment, spots: new Map() });
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    const was = last.current;
    const plinths = [...el.querySelectorAll<HTMLElement>('.vote-plinth')];
    // Offsets, not boxes, so a plinth still on its way counts as where it is going.
    const spots = new Map(
      plinths.map((li): [ThemeId, Point] => {
        const block = li.querySelector<HTMLElement>('.vote-block')!;
        return [themeOf(li), { x: li.offsetLeft + block.offsetLeft, y: li.offsetTop + block.offsetTop }];
      }),
    );
    last.current = { moment, spots };
    if (!watched || moment === was.moment) return;
    for (const li of plinths) {
      const [from, to] = [was.spots.get(themeOf(li)), spots.get(themeOf(li))!];
      if (from && (from.x !== to.x || from.y !== to.y)) flyFrom(li, { x: from.x - to.x, y: from.y - to.y });
    }
    const stage = el.querySelector<HTMLElement>('.vote-topic');
    if (stage) flyFrom(stage, { x: 0, y: 60 });
  });
}

/** Flies a pebble from a point on the screen to where it already is, over everything it passes. */
function toss(el: HTMLElement | undefined, from: Point): void {
  if (!el) return;
  const box = el.getBoundingClientRect();
  const land = () => el.classList.remove('flying');
  el.classList.add('flying');
  el.addEventListener('transitionend', land, { once: true });
  el.addEventListener('transitioncancel', land, { once: true });
  flyFrom(el, { x: from.x - box.left - box.width / 2, y: from.y - box.top - box.height / 2 });
}

interface Drop {
  readonly theme: ThemeId;
  readonly at: Point;
}

/** Your own pebbles between the hand and the plinths, moved by the view and not by the click that asked for it. */
function useFlights(root: RefObject<HTMLDivElement | null>, view: PlayerView, watched: boolean, dropped: RefObject<Drop | null>): void {
  const last = useRef(view);
  useLayoutEffect(() => {
    const was = last.current;
    last.current = view;
    const el = root.current;
    if (!el || !watched || was === view || was.votes.kind !== 'open' || view.votes.kind !== 'open') return;
    const slots = el.querySelectorAll<HTMLElement>('.vote-slot');
    const centre = (box: DOMRect): Point => ({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
    const left = view.you.pebblesLeft;
    for (const { id } of view.themes) {
      const [before, now] = [mineOn(was, id), mineOn(view, id)];
      if (before === now) continue;
      const zone = el.querySelector(`[data-vote-theme="${id}"] .vote-zone`)!;
      if (now > before) {
        const slot = slots[left];
        const from = dropped.current?.theme === id ? dropped.current.at : slot && centre(slot.getBoundingClientRect());
        if (from) toss([...zone.querySelectorAll<HTMLElement>('.vote-pebble')].at(-1), from);
        dropped.current = null;
      } else {
        const box = zone.getBoundingClientRect();
        toss(slots[left - 1]?.querySelector<HTMLElement>('.vote-pebble') ?? undefined, { x: box.left + box.width / 2, y: box.bottom - 14 });
      }
    }
  }, [root, view, watched, dropped]);
}

function Signs({ view }: { view: PlayerView }) {
  const ungrouped = view.cards.filter((c) => c.theme === null).length;
  const { pebbles } = view.rules;
  return (
    <>
      {view.votes.kind === 'open' ? (
        <section className="scene-sign">
          <h3>What should we talk about?</h3>
          <p>
            Drop your {pebbles === 1 ? 'pebble' : `${pebbles} pebbles`} on the {pebbles === 1 ? 'theme' : 'themes'} worth discussing
            {pebbles > 1 && <>, {stackCopy(view.rules)}</>}. Take one back any time. The wall hides every total until the facilitator closes voting.
          </p>
        </section>
      ) : (
        view.topic === null && (
          <section className="scene-sign">
            <h3>{view.discussed.length > 0 ? 'Next on the ridge' : 'The wall is down'}</h3>
            <p>
              {view.discussed.length > 0
                ? 'Pick up the next topic when the facilitator starts it.'
                : 'Every pebble the room dropped, stacked by theme. Most pebbles first.'}
            </p>
          </section>
        )
      )}
      {ungrouped > 0 && (
        <p className="scene-sign vote-ungrouped" data-vote-ungrouped={ungrouped}>
          {ungrouped === 1 ? '1 card is' : `${ungrouped} cards are`} not in a theme, so {ungrouped === 1 ? 'it cannot' : 'they cannot'} get pebbles.
        </p>
      )}
    </>
  );
}

/**
 * The vote as one scene on the ridge (art/vote/lab.html). While voting is open one wall stands in front of it and
 * nothing here says how anyone else voted, but for the one room count (D5).
 */
export function VotePanel() {
  const view = useRetro((s) => s.view);
  const dispatch = useRetro((s) => s.dispatch);
  const shown = useClientStore((s) => boardOpen(s.input) && s.boardPanel === 'phase');
  const watched = shown && !reducedMotion();
  const { votes, topic } = view;

  const [was, setWall] = useState(() => nextWall(null, votes.kind, watched));
  const wall = nextWall(was, votes.kind, watched);
  if (wall !== was) setWall(wall);
  useEffect(() => {
    if (wall !== 'breaking') return;
    const end = setTimeout(() => setWall('down'), BREAK_MS);
    return () => clearTimeout(end);
  }, [wall]);

  const [over, setOver] = useState<ThemeId | null>(null);
  if (votes.kind === 'closed' && over !== null) setOver(null);

  const root = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const signs = useRef<HTMLDivElement>(null);
  const dropped = useRef<Drop | null>(null);
  const frame = useFrame(field, signs);
  useSlides(field, `${votes.kind} ${topic?.theme ?? ''}`, watched);
  useFlights(root, view, watched, dropped);

  const drop = async (theme: ThemeId, at: Point) => {
    dropped.current = { theme, at };
    if ((await dispatch({ type: 'vote/cast', theme })) !== null) dropped.current = null;
  };

  return (
    <Scene backdrop={RIDGE}>
      <div
        ref={root}
        className={`vote${wall === 'breaking' ? ' breaking' : ''}${topic ? ' discussing' : ''}`}
        style={{ '--cols': plinthColumns(view.themes.length, frame.width), '--most': view.rules.maxOnOneTheme } as CSSProperties}
        data-vote={votes.kind}
      >
        {wall !== 'down' && <Wall state={wall} frame={frame} />}
        <div ref={field} className="vote-field">
          <div ref={signs} className="vote-signs">
            <Signs view={view} />
          </div>
          {topic && <TopicStage view={view} theme={topic.theme} />}
          {votes.kind === 'open' ? <Plinths view={view} over={over} /> : <Ranking view={view} width={frame.width} />}
        </div>
        {votes.kind === 'open' ? <HandTray view={view} spent={votes.spent} onOver={setOver} onDrop={drop} /> : <RuleTray view={view} />}
      </div>
    </Scene>
  );
}
