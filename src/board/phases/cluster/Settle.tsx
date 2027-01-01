import { Component, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { reducedMotion } from '../../../app/motion';
import type { PlayerView, PublicCard } from '../../../retro/project';
import type { CardId, ThemeId } from '../../../retro/types';
import { flyFrom, type Point } from '../../scene/fly';
import { GhostCard } from './Card';
import { flights, type Flight } from './cluster';

export type ListName = 'loose' | 'open';

/** Just past the flight's CSS transition. */
const FLIGHT_MS = 560;

export const isShown = (el: Element | null | undefined): el is HTMLElement => !!el && el.getClientRects().length > 0;
export const listOf = (root: HTMLElement, list: ListName) => root.querySelector<HTMLElement>(list === 'loose' ? '[data-loose] ul' : '[data-theme-cards] ul');
export const cardOf = (root: HTMLElement, card: CardId) => root.querySelector<HTMLElement>(`[data-card="${card}"]`);
const cardsIn = (list: HTMLElement | null) => [...(list?.querySelectorAll<HTMLElement>('[data-card]') ?? [])];

/** Focuses a card and scrolls nothing. */
function focusPick(card: HTMLElement | null | undefined): boolean {
  if (!isShown(card)) return false;
  card.querySelector<HTMLElement>('[data-card-pick]')?.focus({ preventScroll: true });
  return true;
}

/** Focuses a card and scrolls its own list to it. The board around it scrolls only with `scrollBoard`. */
export function focusCard(card: HTMLElement | null | undefined, scrollBoard = false): boolean {
  if (!isShown(card)) return false;
  card.querySelector<HTMLElement>('[data-card-pick]')?.focus({ preventScroll: !scrollBoard });
  const list = card.parentElement!;
  const bottom = card.offsetTop + card.offsetHeight + 10;
  if (card.offsetTop - 6 < list.scrollTop) list.scrollTop = card.offsetTop - 6;
  else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  return true;
}

/** The card now at `at` in a list, or the last one when the list has become shorter. */
function cardAt(root: HTMLElement, list: ListName, at: number): HTMLElement | undefined {
  const cards = cardsIn(listOf(root, list));
  return cards[Math.min(at, cards.length - 1)];
}

export const focusAt = (root: HTMLElement, list: ListName, at: number, scrollBoard = false) => focusCard(cardAt(root, list, at), scrollBoard);

interface Spot {
  readonly list: ListName;
  /** From the top of the list's box, by layout: a slide still in flight does not count. */
  readonly top: number;
  /** Where it is drawn right now, slides included. */
  readonly rect: DOMRect;
  readonly visible: boolean;
}

interface Focus {
  readonly el: Element;
  readonly card: CardId | null;
  readonly list: ListName;
  readonly at: number;
}

interface Before {
  readonly cards: ReadonlyMap<CardId, Spot>;
  readonly scroll: Readonly<Record<ListName, number>>;
  readonly islets: ReadonlyMap<ThemeId, DOMRect>;
  /** What the board keeps in place. */
  readonly anchor: { readonly el: HTMLElement; readonly top: number } | null;
  readonly focus: Focus | null;
}

interface GhostSpec {
  readonly key: number;
  readonly card: PublicCard;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly from: Point;
  /** It ends on an islet or the strip, too small to read. */
  readonly shrinks: boolean;
  /** The real card, unseen until the ghost lands on it. */
  readonly hides: HTMLElement | null;
}

const overlaps = (r: DOMRect, box: DOMRect) => r.height > 0 && r.bottom > box.top + 10 && r.top < box.bottom - 10;

/** Moves a box that is scrolled out of `box` to its nearest edge. */
function clamp(r: DOMRect, box: DOMRect): DOMRect {
  const x = Math.max(box.left, Math.min(r.left, box.right - r.width));
  const y = Math.max(box.top, Math.min(r.top, box.bottom - r.height));
  return new DOMRect(x, y, r.width, r.height);
}

/** A card-sized box in the middle of an islet or the strip, for a card with no place of its own to fly from or to. */
const middleOf = (r: DOMRect) => new DOMRect(r.left + r.width / 2 - 110, r.top + r.height / 2 - 30, 220, 60);

/** The card's box at rest, even while a slide is moving it. */
function restOf(card: HTMLElement): DOMRect {
  const list = card.parentElement!;
  const box = list.getBoundingClientRect();
  return new DOMRect(box.left + card.offsetLeft, box.top + card.offsetTop - list.scrollTop, card.offsetWidth, card.offsetHeight);
}

/** What scrolls the lagoon: the board's body, or on a phone the whole board. */
function scrollerOf(root: HTMLElement): HTMLElement | null {
  const body = root.closest<HTMLElement>('[data-board-body]');
  return body && getComputedStyle(body).overflowY === 'visible' ? body.closest<HTMLElement>('[data-board]') : body;
}

/** The islet or the panes the player is at: under the mouse, else in focus, else in the middle of the board. */
function readAnchor(root: HTMLElement): Before['anchor'] {
  const panes = root.querySelector<HTMLElement>('.cluster-panes')!;
  const board = scrollerOf(root)?.getBoundingClientRect();
  // The wide layout has no box around the panes, and nothing there pushes anything.
  if (!board || !isShown(panes)) return null;
  const placeOf = (el: Element | null | undefined) => el?.closest<HTMLElement>('.cluster-islet, .cluster-panes');
  const inSight = (el: HTMLElement | null | undefined) => (el && root.contains(el) && overlaps(el.getBoundingClientRect(), board) ? el : null);
  // A touch screen keeps the last tap as its hover.
  const hovered = window.matchMedia('(hover: hover)').matches ? [...root.querySelectorAll(':hover')].at(-1) : null;
  const middle = board.top + board.height / 2;
  const el =
    inSight(placeOf(hovered)) ??
    inSight(document.activeElement?.matches(':focus-visible') ? placeOf(document.activeElement) : null) ??
    (panes.getBoundingClientRect().top < middle ? panes : inSight([...root.querySelectorAll<HTMLElement>('.cluster-islet')].find((i) => i.getBoundingClientRect().bottom > middle)));
  return el ? { el, top: el.getBoundingClientRect().top } : null;
}

function read(root: HTMLElement): Before {
  const cards = new Map<CardId, Spot>();
  const scroll = { loose: 0, open: 0 };
  for (const name of ['loose', 'open'] as const) {
    const list = listOf(root, name);
    if (!list) continue;
    const box = list.getBoundingClientRect();
    scroll[name] = list.scrollTop;
    for (const el of cardsIn(list)) {
      const rect = el.getBoundingClientRect();
      cards.set(el.dataset.card as CardId, { list: name, top: el.offsetTop - list.scrollTop, rect, visible: overlaps(rect, box) });
    }
  }
  const islets = new Map([...root.querySelectorAll<HTMLElement>('[data-theme]')].map((el) => [el.dataset.theme as ThemeId, el.querySelector('svg')!.getBoundingClientRect()]));
  return { cards, scroll, islets, anchor: readAnchor(root), focus: readFocus(root) };
}

function readFocus(root: HTMLElement): Focus | null {
  const el = document.activeElement;
  if (!el || !root.contains(el)) return null;
  const card = el.closest<HTMLElement>('[data-card]');
  return {
    el,
    card: (card?.dataset.card as CardId | undefined) ?? null,
    list: card?.closest('[data-loose]') ? 'loose' : 'open',
    at: card ? [...card.parentElement!.children].indexOf(card) : 0,
  };
}

/**
 * Below the wide layout the lagoon is above the cards and the board scrolls, so a new row of islets
 * would push things out from under the pointer. This keeps what the player is aiming at in place.
 */
function settleBoard(root: HTMLElement, { anchor }: Before): void {
  const board = scrollerOf(root);
  if (board && anchor && isShown(anchor.el)) board.scrollTop += anchor.el.getBoundingClientRect().top - anchor.top;
}

/** Keeps what the player was reading in place, and slides the cards that made room. */
function settleList(root: HTMLElement, name: ListName, before: Before): void {
  const list = listOf(root, name);
  if (!isShown(list)) return;
  const stayed = cardsIn(list).flatMap((el) => {
    const was = before.cards.get(el.dataset.card as CardId);
    return was?.list === name ? [{ el, was }] : [];
  });
  const anchor = before.scroll[name] > 0 && stayed.find((s) => s.was.visible);
  if (anchor) list.scrollTop = anchor.el.offsetTop - anchor.was.top;
  const box = list.getBoundingClientRect();
  for (const { el, was } of stayed) {
    const rest = restOf(el);
    const y = was.rect.top - rest.top;
    if (Math.abs(y) >= 1 && (was.visible || overlaps(rest, box))) flyFrom(el, { x: 0, y });
  }
}

interface Props {
  readonly root: RefObject<HTMLDivElement | null>;
  readonly view: PlayerView;
  readonly open: ThemeId | null;
  readonly held: CardId | null;
  /** This player's moves the room has not answered yet, and where they let go of any card they dragged. */
  readonly sent: RefObject<readonly { readonly card: CardId; readonly from: DOMRect | undefined }[]>;
}

/**
 * Draws a changed view as movement, the same way whoever moved the card, and keeps the player's
 * focus and scroll through it. A class, because only getSnapshotBeforeUpdate sees the page as it
 * was before the change.
 */
export class Settle extends Component<Props, { readonly ghosts: readonly GhostSpec[] }, Before | null> {
  state = { ghosts: [] as readonly GhostSpec[] };
  private lastKey = 0;

  getSnapshotBeforeUpdate(prev: Props): Before | null {
    const root = this.props.root.current;
    if (!root || prev === this.props) return null;
    if (prev.view === this.props.view) return { cards: new Map(), scroll: { loose: 0, open: 0 }, islets: new Map(), anchor: null, focus: readFocus(root) };
    return read(root);
  }

  componentDidUpdate(prev: Props, _: unknown, before: Before | null): void {
    const root = this.props.root.current;
    if (!before || !isShown(root)) return;
    if (prev.view !== this.props.view) {
      settleBoard(root, before);
      settleList(root, 'loose', before);
      if (prev.open === this.props.open) settleList(root, 'open', before);
      const moved = reducedMotion() ? [] : flights(prev.view, this.props.view);
      if (moved.length > 0) {
        const ghosts = moved.map((f) => this.ghostOf(root, f, before));
        this.setState((s) => ({ ghosts: [...s.ghosts.filter((g) => !moved.some((f) => f.card === g.card.id)), ...ghosts] }));
      }
    }
    if (before.focus) this.keepFocus(root, before.focus);
  }

  private ghostOf(root: HTMLElement, { card, from, to }: Flight, before: Before): GhostSpec {
    const scene = root.getBoundingClientRect();
    const lagoon = root.querySelector('.cluster-islets')!.getBoundingClientRect();
    const strip = middleOf(root.querySelector('[data-cluster-strip]')!.getBoundingClientRect());
    const beach = listOf(root, 'loose')!;

    const dropped = this.props.sent.current.filter((p) => p.card === card).at(-1)?.from;
    const was = before.cards.get(card);
    const oldIslet = from && before.islets.get(from);
    const start =
      dropped ||
      (was?.visible && was.rect) ||
      (oldIslet && middleOf(clamp(oldIslet, lagoon))) ||
      (was && isShown(beach) && clamp(was.rect, beach.getBoundingClientRect())) ||
      strip;

    const landing = to === null ? cardOf(root, card) : null;
    const hides = isShown(landing) ? landing : null;
    const islet = to && root.querySelector(`[data-theme="${to}"] svg`);
    const end = hides ? clamp(restOf(hides), beach.getBoundingClientRect()) : islet ? middleOf(clamp(islet.getBoundingClientRect(), lagoon)) : strip;

    const width = hides ? end.width : start.width;
    const left = end.left + end.width / 2 - width / 2;
    const top = hides ? end.top : end.top + end.height / 2 - start.height / 2;
    return {
      key: ++this.lastKey,
      card: this.props.view.cards.find((c) => c.id === card)!,
      left: left - scene.left,
      top: top - scene.top,
      width,
      from: { x: start.left + start.width / 2 - width / 2 - left, y: start.top - top },
      shrinks: !hides,
      hides,
    };
  }

  /**
   * Only when the change took the focused control away; otherwise focus is the player's own.
   * It never scrolls: the change may be a teammate's, and the focused card out of sight.
   */
  private keepFocus(root: HTMLElement, { el, card, list, at }: Focus): void {
    const active = document.activeElement;
    if (isShown(el) || (active !== document.body && active !== el)) return;
    if (card) {
      if (focusPick(cardOf(root, card))) return;
      const down = card === this.props.held && root.querySelector<HTMLElement>('[data-cluster-down]');
      if (down) return down.focus({ preventScroll: true });
      if (focusPick(cardAt(root, list, at))) return;
    }
    root.focus({ preventScroll: true });
  }

  render() {
    return this.state.ghosts.map((g) => (
      <Ghost key={g.key} ghost={g} onLanded={() => this.setState((s) => ({ ghosts: s.ghosts.filter((x) => x.key !== g.key) }))} />
    ));
  }
}

function Ghost({ ghost: { card, left, top, width, from, shrinks, hides }, onLanded }: { ghost: GhostSpec; onLanded: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    flyFrom(ref.current!, from);
    if (hides) hides.style.opacity = '0';
    return () => {
      if (hides) hides.style.opacity = '';
    };
    // Mount only: a ghost makes one flight.
  }, []);
  useEffect(() => {
    // A timer, not transitionend: a board closed mid-flight never sends one.
    const t = setTimeout(onLanded, FLIGHT_MS);
    return () => clearTimeout(t);
  }, []);
  return <GhostCard ref={ref} card={card} className={shrinks ? 'shrinks' : ''} style={{ left, top, width }} />;
}
