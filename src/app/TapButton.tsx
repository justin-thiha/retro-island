import { useCallback, useRef, type ButtonHTMLAttributes, type PointerEvent } from 'react';

interface TapButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> {
  readonly onTap: () => void;
  /** Acts as the finger lands, not as it lifts, and says when it lifts. */
  readonly onHold?: (down: boolean) => void;
}

/** A click this soon after a touch or a pen acted is the same tap. */
const SAME_TAP_MS = 700;

/**
 * A button that works while another finger holds the joystick. Browsers send no click for a second finger, so a touch
 * acts on its own pointer events, and its click, which would land on whatever the tap opened, never comes. A mouse and
 * a screen reader still click.
 */
export function TapButton({ onTap, onHold, ...props }: TapButtonProps) {
  // On the element itself, because the tap can take the button off the page before the finger's `touchend` comes.
  const quiet = useCallback((el: HTMLButtonElement | null) => {
    if (!el) return;
    const stop = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
    };
    el.addEventListener('touchend', stop, { passive: false });
  }, []);
  const acted = useRef(-Infinity);
  const tap = (e: PointerEvent) => {
    acted.current = e.timeStamp;
    onTap();
  };
  const up = (e: PointerEvent<HTMLButtonElement>) => {
    if (onHold) return onHold(false);
    if (e.pointerType === 'mouse') return;
    const { left, right, top, bottom } = e.currentTarget.getBoundingClientRect();
    if (e.clientX >= left && e.clientX <= right && e.clientY >= top && e.clientY <= bottom) tap(e);
  };
  return (
    <button
      {...props}
      ref={quiet}
      type="button"
      onPointerDown={(e) => {
        if (!onHold || e.pointerType === 'mouse') return;
        onHold(true);
        tap(e);
      }}
      onPointerUp={up}
      onPointerCancel={() => onHold?.(false)}
      onClick={(e) => {
        // A pen sends no touch events, so its click still comes.
        if (e.timeStamp - acted.current < SAME_TAP_MS) return;
        // Held and let go at once: one jump.
        onHold?.(true);
        onHold?.(false);
        onTap();
      }}
    />
  );
}
