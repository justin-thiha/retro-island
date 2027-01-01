import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import type { CardId } from '../../../retro/types';
import type { DropTarget } from './cluster';

const DRAG_START_PX = 6;

/** What is under the pointer: where a drop would put the card, and which part of the scene to mark. */
export interface Aim {
  readonly mark: string;
  readonly target: DropTarget;
}

interface Press {
  readonly card: CardId;
  readonly pointer: number;
  readonly x: number;
  readonly y: number;
  /** The card's box when it was pressed. */
  readonly box: DOMRect;
}

/**
 * Dragging a card with a mouse or a pen. The listeners sit on the window, so a teammate's move
 * that takes the pressed card out of its list does not end the drag.
 */
export function useCardDrag({ root, aim, onStart, onDrop }: {
  root: RefObject<HTMLElement | null>;
  aim: (card: CardId, x: number, y: number) => Aim | null;
  onStart: () => void;
  onDrop: (card: CardId, target: DropTarget, from: DOMRect) => void;
}) {
  const [press, setPress] = useState<Press | null>(null);
  const [moving, setMoving] = useState(false);
  const [over, setOver] = useState<string | null>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const at = useRef({ x: 0, y: 0 });
  // The browser may send the card a click after a drag. A keyboard click has detail 0 and always counts.
  const dragged = useRef(false);

  const stop = () => {
    setPress(null);
    setMoving(false);
    setOver(null);
  };
  const farEnough = (p: Press, e: PointerEvent) => Math.hypot(e.clientX - p.x, e.clientY - p.y) >= DRAG_START_PX;
  const paint = () => {
    const scene = root.current?.getBoundingClientRect();
    if (!press || !scene || !ghost.current) return;
    const dx = at.current.x - press.x;
    const dy = at.current.y - press.y;
    const lean = Math.max(-6, Math.min(6, dx / 40));
    ghost.current.style.transform = `translate(${press.box.left - scene.left + dx}px, ${press.box.top - scene.top + dy}px) rotate(${lean}deg)`;
  };

  const move = useEffectEvent((e: PointerEvent) => {
    if (e.pointerId !== press?.pointer) return;
    // Released where the window could not see it, such as over a context menu.
    if (e.buttons === 0) return stop();
    at.current = { x: e.clientX, y: e.clientY };
    if (!moving) {
      if (!farEnough(press, e)) return;
      setMoving(true);
      onStart();
    }
    paint();
    setOver(aim(press.card, e.clientX, e.clientY)?.mark ?? null);
  });
  const up = useEffectEvent((e: PointerEvent) => {
    if (e.pointerId !== press?.pointer) return;
    stop();
    // Measured here too: a fast flick can end before its moves are drawn.
    if (!moving && !farEnough(press, e)) return;
    dragged.current = true;
    if (!moving) onStart();
    const hit = aim(press.card, e.clientX, e.clientY);
    const { left, top, width, height } = press.box;
    if (hit) onDrop(press.card, hit.target, new DOMRect(left + e.clientX - press.x, top + e.clientY - press.y, width, height));
  });
  const cancel = () => {
    dragged.current = true;
    stop();
  };
  const lost = useEffectEvent((e: PointerEvent) => {
    if (e.pointerId === press?.pointer) cancel();
  });

  useEffect(() => {
    if (!press) return;
    const off = new AbortController();
    window.addEventListener('pointermove', (e) => move(e), { signal: off.signal });
    window.addEventListener('pointerup', (e) => up(e), { signal: off.signal });
    window.addEventListener('pointercancel', (e) => lost(e), { signal: off.signal });
    return () => off.abort();
  }, [press]);

  useLayoutEffect(() => {
    if (moving) paint();
    // Once, to put the new ghost under the pointer; each move paints itself after that.
  }, [moving]);

  return {
    card: moving && press ? press.card : null,
    width: press?.box.width,
    over,
    ghost,
    cancel,
    start: (card: CardId) => (e: ReactPointerEvent<HTMLLIElement>) => {
      dragged.current = false;
      if (e.pointerType === 'touch' || e.button !== 0 || !e.isPrimary) return;
      if ((e.target as Element).closest('button:not([data-card-pick])')) return;
      at.current = { x: e.clientX, y: e.clientY };
      setPress({ card, pointer: e.pointerId, x: e.clientX, y: e.clientY, box: e.currentTarget.getBoundingClientRect() });
    },
    endedWith: (e: MouseEvent) => e.detail > 0 && dragged.current,
  };
}
