import { useEffect, type RefObject } from 'react';
import { reducedMotion } from '../app/motion';
import type { RoomClient } from '../net/room';
import type { PlayerView } from '../retro/project';
import { followViews } from '../world/followViews';
import { motions, type Motion } from '../world/motion/diff';

const HIGHLIGHT_MS = 600;

/** What the board shows for a motion's thing. */
function shownAs(root: HTMLElement, view: PlayerView, { key, kind }: Motion): Element | null | undefined {
  const [, name = '', n] = key.split(':');
  const one = (attribute: string, value: string) => root.querySelector(`[data-${attribute}="${value}"]`);
  switch (kind) {
    case 'land':
      // The pile stops growing at its most blocks, and they are all alike.
      return n === undefined ? one('card-draft', name) : [...(one('gather-column', name)?.querySelectorAll('[data-face-down]') ?? [])].slice(0, Number(n) + 1).at(-1);
    case 'flip':
      return one('card-revealed', name);
    case 'settle':
      return one('vote-theme', name);
    case 'grow':
      return one('theme', view.cards.find((c) => c.id === name)?.theme ?? '');
    case 'unfurl':
      return one('flag', name);
    case 'topple':
    case 'carry':
      return one('signpost', name);
    case 'catch':
      return root.querySelectorAll('[data-campfire-log]')[Number(name)];
  }
}

/** The board already moves everything but the writer's own new card. */
const unanswered = ({ key, kind }: Motion) => kind === 'land' && key.split(':').length === 2;

/** The board's answer to what the island is animating (T79): its row glows for a moment. */
export function useHighlight(room: RoomClient, root: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const glowing = new Map<Element, ReturnType<typeof setTimeout>>();
    const dim = (el: Element) => {
      clearTimeout(glowing.get(el));
      glowing.delete(el);
      el.classList.remove('answered');
    };
    const leave = followViews(room, (prev, next) => {
      if (document.hidden) return;
      const list = reducedMotion() ? motions(prev, next) : motions(prev, next).filter(unanswered);
      if (list.length === 0) return;
      // React has drawn the view by the next frame.
      requestAnimationFrame(() => {
        for (const m of list) {
          const el = root.current && shownAs(root.current, next, m);
          if (!el) continue;
          dim(el);
          el.classList.add('answered');
          glowing.set(el, setTimeout(() => dim(el), HIGHLIGHT_MS));
        }
      });
    });
    return () => {
      leave();
      for (const el of [...glowing.keys()]) dim(el);
    };
  }, [room, root]);
}
