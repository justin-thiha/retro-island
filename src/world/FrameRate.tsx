import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useClientStore } from '../app/clientStore';
import { nextDue, onFrame, type Monitor } from '../app/quality';

/** Asks an on-demand canvas for `hz` frames a second, whatever the display's rate. */
export function FrameTick({ hz }: { hz: number }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    let due = 0;
    let raf = requestAnimationFrame(function tick(now) {
      raf = requestAnimationFrame(tick);
      const next = nextDue(due, now, hz);
      if (next === null) return;
      due = next;
      invalidate();
    });
    return () => cancelAnimationFrame(raf);
  }, [hz, invalidate]);
  return null;
}

const WINDOW_MS = 250;
/** A phone's only step takes the island away, so the slow frames of its first moments do not count. */
const PHONE_GRACE_MS = 5000;

/**
 * Auto's watch: steps the quality down while frames stay slow. It reads the mean over each window, so one
 * odd frame does not end a slow spell and one long stall is not a spell.
 */
export function FrameMonitor() {
  const monitor = useRef<Monitor | null>(null);
  monitor.current ??= {
    step: useClientStore.getState().step,
    slowSince: null,
    holdUntil: useClientStore.getState().phone ? performance.now() + PHONE_GRACE_MS : 0,
  };
  const span = useRef({ from: null as number | null, frames: 0 });
  useFrame(() => {
    const now = performance.now();
    const s = span.current;
    if (s.from === null) {
      s.from = now;
      return;
    }
    s.frames++;
    if (now - s.from < WINDOW_MS) return;
    const mean = (now - s.from) / s.frames;
    s.from = now;
    s.frames = 0;
    const { step, players, stepDown, recipe } = useClientStore.getState();
    // Choosing Auto again starts it over.
    const from = step === monitor.current?.step ? monitor.current : { step, slowSince: null, holdUntil: 0 };
    monitor.current = onFrame(from, mean, now, { players, deviceDpr: window.devicePixelRatio, frameHz: recipe?.frameHz });
    if (monitor.current.step !== step) stepDown(monitor.current.step);
  });
  return null;
}
