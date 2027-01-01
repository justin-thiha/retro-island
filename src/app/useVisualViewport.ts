import { useEffect, useState } from 'react';
import { isTextField } from './useInputMode';

export interface ViewportSignals {
  /** The page's own height, which the keyboard leaves as it was. */
  readonly page: number;
  /** visualViewport.height, in CSS px of the zoomed page. */
  readonly height: number;
  readonly scale: number;
}

/** Shorter than any on-screen keyboard and taller than a browser bar that slides in or a hardware keyboard's strip. */
const SHORTEST_KEYBOARD = 100;

/** The height the on-screen keyboard covers, or 0. Pinch zoom shrinks `height` too, by exactly `scale`. */
export function keyboardHeight({ page, height, scale }: ViewportSignals): number {
  const covered = Math.round(page - height * scale);
  return covered < SHORTEST_KEYBOARD ? 0 : covered;
}

/** Brings the focused field into view, and the button that sends it when both fit. */
function reveal(): void {
  const field = document.activeElement;
  if (!isTextField(field)) return;
  const send = field.closest('form, .gather-composer, .gather-face')?.querySelector('[type="submit"], [data-composer-add], [data-card-action="save"]');
  for (const el of [send, field]) el?.scrollIntoView({ block: 'nearest' });
}

/**
 * The on-screen keyboard's height. While it is up, --keyboard-top and --keyboard-bottom hold how far the part of the
 * page still in view stands from the page's edges, because iOS slides the page under the keyboard and never resizes it.
 */
export function useVisualViewport(): number {
  const [keyboard, setKeyboard] = useState(0);
  // Some Android browsers make the page itself shorter, which leaves the field in view and its button out of it.
  // The page's height while a keyboard has shortened it, else 0.
  const [squeezed, setSqueezed] = useState(0);
  useEffect(() => {
    const seen = window.visualViewport;
    if (!seen) return;
    const root = document.documentElement;
    let width = 0;
    let tallest = 0;
    let short = false;
    let turned = false;
    const read = () => {
      const page = root.clientHeight;
      // Turned with the keyboard up, the page has no full height of its own to compare with yet.
      if (root.clientWidth !== width) [width, tallest, turned] = [root.clientWidth, 0, short];
      else if (page - tallest >= SHORTEST_KEYBOARD) turned = false;
      tallest = Math.max(tallest, page);
      short = (turned || tallest - page >= SHORTEST_KEYBOARD) && matchMedia('(pointer: coarse)').matches;
      setSqueezed(short ? page : 0);
      const height = keyboardHeight({ page: root.clientHeight, height: seen.height, scale: seen.scale });
      // Zoomed in, the player has chosen what to look at.
      const top = height === 0 || seen.scale > 1.01 ? 0 : Math.min(height, Math.max(0, Math.round(seen.offsetTop)));
      root.style.setProperty('--keyboard-top', `${top}px`);
      root.style.setProperty('--keyboard-bottom', `${height - top}px`);
      setKeyboard(height);
    };
    read();
    seen.addEventListener('resize', read);
    seen.addEventListener('scroll', read);
    return () => {
      seen.removeEventListener('resize', read);
      seen.removeEventListener('scroll', read);
      root.style.removeProperty('--keyboard-top');
      root.style.removeProperty('--keyboard-bottom');
    };
  }, []);
  useEffect(() => {
    if (keyboard === 0 && squeezed === 0) return;
    // A phone turned with its keyboard up lays the page out again after this.
    const frame = requestAnimationFrame(reveal);
    document.addEventListener('focusin', reveal);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('focusin', reveal);
    };
  }, [keyboard, squeezed]);
  return keyboard;
}
