import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { useCoarsePointer } from '../../../app/device';
import { useRetro } from '../../../app/store';
import type { PlayerView } from '../../../retro/project';
import type { ThemeId } from '../../../retro/types';
import type { Point } from '../../scene/fly';
import { Brazier, Pebble } from './art';
import { castBlock, mineOn } from './vote';

export const pebbleWord = (n: number) => (n === 1 ? 'pebble' : 'pebbles');

/** Today's rules read "more than one on a theme if you like", as they always have. */
export function stackCopy({ pebbles, maxOnOneTheme }: PlayerView['rules']): string {
  if (maxOnOneTheme === 1) return 'one on a theme at most';
  if (maxOnOneTheme >= pebbles) return 'more than one on a theme if you like';
  return `up to ${maxOnOneTheme} on one theme`;
}

function Plinth({ view, theme, name, over }: { view: PlayerView; theme: ThemeId; name: string; over: boolean }) {
  const dispatch = useRetro((s) => s.dispatch);
  const plinth = useRef<HTMLLIElement>(null);
  const mine = mineOn(view, theme);
  const block = castBlock(view, theme);

  // A press can disable its own button. The focus then waits on the plinth, where one Enter too many does nothing;
  // on the other button it would undo the vote.
  useLayoutEffect(() => {
    const focused = document.activeElement;
    if (focused?.matches(':disabled') && plinth.current?.contains(focused)) plinth.current.focus({ preventScroll: true });
  }, [mine, block]);

  return (
    <li ref={plinth} tabIndex={-1} className={over ? 'vote-plinth over' : 'vote-plinth'} data-vote-theme={theme}>
      <span className="vote-block">
        <span className="vote-name">{name}</span>
      </span>
      <span className="vote-zone">
        {Array.from({ length: mine }, (_, i) => (
          <Pebble key={i} />
        ))}
        <span className={mine > 0 ? 'vote-mine' : 'sr-only'} data-vote-mine={mine}>
          <span className="sr-only">Your pebbles on {name}: </span>
          {mine}
          <span aria-hidden="true"> yours</span>
        </span>
      </span>
      <button type="button" className="btn vote-cast" data-vote-cast disabled={block !== null} onClick={() => dispatch({ type: 'vote/cast', theme })}>
        {block ?? 'Drop a pebble'}
        <span className="sr-only"> on {name}</span>
      </button>
      <button type="button" className="btn vote-take" data-vote-take disabled={mine === 0} onClick={() => dispatch({ type: 'vote/take', theme })}>
        {mine === 0 ? 'None of yours' : 'Take one back'}
        <span className="sr-only">
          {mine === 0 ? ' on' : ' from'} {name}
        </span>
      </button>
    </li>
  );
}

/** The plinths, in the order the themes were made, so nothing moves as votes arrive. `over` is the one a dragged pebble hangs over. */
export function Plinths({ view, over }: { view: PlayerView; over: ThemeId | null }) {
  return (
    <ul className="vote-plinths">
      {view.themes.map((t) => (
        <Plinth key={t.id} view={view} theme={t.id} name={t.name} over={t.id === over} />
      ))}
    </ul>
  );
}

interface Drag {
  readonly pointer: number;
  readonly slot: number;
  readonly from: Point;
  readonly dx: number;
  readonly dy: number;
  /** Let go over a plinth: the pebble waits there until the room answers. */
  readonly dropped: boolean;
}

interface HandProps {
  readonly view: PlayerView;
  readonly onOver: (theme: ThemeId | null) => void;
  /** Settles once the room has answered. */
  readonly onDrop: (theme: ThemeId, at: Point) => Promise<unknown>;
}

/** Your pebbles. Dragging one onto a plinth is a second way to press its button, for a mouse or a finger. */
function Hand({ view, onOver, onDrop }: HandProps) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const left = view.you.pebblesLeft;

  const under = (e: PointerEvent): ThemeId | null => {
    const plinth = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-vote-theme]');
    const theme = view.themes.find((t) => t.id === plinth?.getAttribute('data-vote-theme'))?.id;
    return theme !== undefined && castBlock(view, theme) === null ? theme : null;
  };
  const held = (e: PointerEvent) => (drag?.pointer === e.pointerId && !drag.dropped ? drag : null);
  const cancel = (e: PointerEvent) => {
    if (!held(e)) return;
    onOver(null);
    setDrag(null);
  };

  return (
    <div
      className="vote-hand"
      aria-hidden="true"
      onPointerDown={(e) => {
        const slot = [...e.currentTarget.children].findIndex((el) => el.contains(e.target as Node));
        if (!e.isPrimary || e.button !== 0 || slot < 0 || slot >= left) return;
        // Keeps the focus where it is, and the page from selecting text under the drag.
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag({ pointer: e.pointerId, slot, from: { x: e.clientX, y: e.clientY }, dx: 0, dy: 0, dropped: false });
      }}
      onPointerMove={(e) => {
        const d = held(e);
        if (!d) return;
        setDrag({ ...d, dx: e.clientX - d.from.x, dy: e.clientY - d.from.y });
        onOver(under(e));
      }}
      onPointerUp={(e) => {
        const d = held(e);
        if (!d) return;
        onOver(null);
        const theme = under(e);
        if (theme === null) return setDrag(null);
        const dropped = { ...d, dx: e.clientX - d.from.x, dy: e.clientY - d.from.y, dropped: true };
        setDrag(dropped);
        void onDrop(theme, { x: e.clientX, y: e.clientY }).then(() => setDrag((now) => (now === dropped ? null : now)));
      }}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
    >
      {Array.from({ length: view.rules.pebbles }, (_, i) => (
        <span
          key={i}
          className={`vote-slot${i < left ? ' full' : ''}${drag?.slot === i ? ' carried' : ''}`}
          style={drag?.slot === i ? { '--drag': `translate(${drag.dx}px, ${drag.dy}px)` } as CSSProperties : undefined}
        >
          {i < left && <Pebble />}
        </span>
      ))}
    </div>
  );
}

export function HandTray({ view, spent, ...hand }: HandProps & { spent: number }) {
  const touch = useCoarsePointer();
  const left = view.you.pebblesLeft;
  // The run sheet counts the vote against the same number (runsheet.ts).
  const everyone = view.players.length;
  return (
    <section className="scene-tray vote-tray vote-tray-open" aria-label="Your pebbles">
      <Hand view={view} {...hand} />
      <div className="vote-left">
        <p className="vote-count" role="status" data-vote-left={left}>
          {left} {pebbleWord(left)} left
        </p>
        <p className="vote-hint">{left > 0 ? (touch ? 'Tap a plinth, or drag one over.' : 'Click a plinth, or drag one over.') : 'Take one back to change your mind.'}</p>
      </div>
      <div className="vote-room">
        <Brazier heat={everyone > 0 ? Math.min(1, spent / everyone) : 0} />
        <p data-vote-spent={spent}>
          <b>
            {spent} of {everyone}
          </b>{' '}
          people have dropped all their pebbles.
        </p>
      </div>
    </section>
  );
}
